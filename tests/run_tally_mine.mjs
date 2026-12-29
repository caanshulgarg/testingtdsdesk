// node tests/run_tally_mine.mjs - next-fix-tally-mine-1229 (the owner: "if monu has opened fincom and tally and connected
// it then it should show green over it..but if zeeshan has opened fincom but he has not opened tally then it should show
// red"). One FinCom login for every Windows login of a shared server, each login its own FinCom Bridge (staging: one
// member, ~14 bridges on one server). The Tally sign is THIS person's own bridge's only (found by its Windows session):
//   1. their bridge heard now, a company open in their Tally: green "Connected"; for that client: green
//   2. their bridge heard now, their Tally not open: red, with the plain reason
//   3. their bridge not heard (stopped): red "Not connected"
//   4. their Tally open with another company than the client's: amber, its own words (never "not connected")
//   5. another login's Tally having the company open never makes this person's sign green
//   6. the member's saved bridge (another login's, silent for days) is never this person's when their own answers here
//   7. no bridge of theirs found here (a laptop): grey, nothing of anyone else's
// Made-up logins and companies only. APP=<another app/src> runs it on other code. Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.APP || path.join(HERE_DIR, "..", "app", "src");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const G = globalThis, store = {};
G.window = G;
G.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
G.TLight = { st: { loaded: true, devs: [], cos: [] } };
G.S = { firm: { firmName: "MADE UP FIRM" }, companies: {}, account: { me: { role: "owner" } } };
G.render = () => {};
let cfg = { url: "http://127.0.0.1:9101", key: "", bridgeId: "" };
G.Bridge = { cfg: () => cfg, on: () => !!cfg.key, blocked: () => false, urlPort: (u) => Number((String(u).match(/:(\d+)/) || [])[1] || 0), st: { state: "off" } };
// the one member's saved bridge: another login's, silent for 12 days
G.TCloud = { pane: { devices: [], companies: [], links: [{ user_id: "u1", bridge_id: "go-aaaaaa000001", device_id: "dev-a" }] }, on: () => true, me: () => "u1" };
const tick = () => new Promise((r) => setTimeout(r, 5));
const OB = await import(pathToFileURL(path.join(APP, "lib/ownBridge.js")).href);
const forCo = OB.forCo || (() => ({ icon: "missing", word: "", line: "" }));   // (the code before the fix has none)

const PC = "MADEUP-SRV", ago = (m) => new Date(Date.now() - m * 60000).toISOString();
// a login's computer key: its bridge's beat (Tally ports as the bridge sends them)
const dev = (id, login, bid, port, at, open, tallyOk) => ({ id, name: PC + " · " + PC + "\\" + login, main_bridge: bid,
  info: { user: PC + "\\" + login, computer: PC, bridges: { [bid]: { at, user: PC + "\\" + login, version: "2.5.41" } },
    beat: { at, bridge: bid, bridgePort: port, windowsUser: PC + "\\" + login, version: "2.5.41", computer: PC, tally: !!tallyOk, tallyState: tallyOk ? "open" : "closed",
      tallyWhy: tallyOk ? "" : "no Tally running in this login", open, ports: [{ port: 9000 + port % 100, ok: !!tallyOk, skipped: false, reason: tallyOk ? "open" : "closed" },
        { port: 601, ok: false, skipped: true, reason: "another user", error: "Tally of someone else" }] } } });
const setDevs = (...ds) => { G.TLight.st.devs = ds; };
// this browser's look on 127.0.0.1: the bridge in this browser's own Windows session (sameSession true), the others false
const here = (mine, ...others) => { OB.LOCALB.list = [mine, ...others].map((x, i) => ({ bridge: true, version: "2.5.41", sameSession: i === 0, bridgeId: i === 0 ? x.bid : undefined, bridgePort: x.port, port: x.port, windowsUser: PC + "\\" + x.login })); };
const MONU = { login: "monu", bid: "go-bbbbbb000002", port: 9101 }, ZEE = { login: "zeeshan", bid: "go-cccccc000003", port: 9104 }, ANS = { login: "anshul", bid: "go-aaaaaa000001", port: 9111 };
const CO1 = "MADE UP TRADERS PRIVATE LIMITED", CO2 = "MADE UP EVENTS LLP";

console.log("== 1. Monu: own bridge heard, a company open in their Tally");
setDevs(dev("dev-m", "monu", MONU.bid, 9101, ago(0.3), [CO1], true), dev("dev-z", "zeeshan", ZEE.bid, 9104, ago(0.3), [], false), dev("dev-a", "anshul", ANS.bid, 9111, ago(60 * 24 * 12), [CO2], true));
here(MONU, ZEE, ANS);
// (this browser's own link to the bridge failed: its key held, its /status not answered: the heartbeat decides)
cfg = { url: "http://127.0.0.1:9101", key: "made-up-key", bridgeId: MONU.bid }; G.Bridge.st = { state: "down" };
await tick();
let i = OB.icon();
ok(OB.ownBridge() && OB.ownBridge().id === MONU.bid, "1. the own bridge is the one in this Windows session (" + (OB.ownBridge() || {}).id + ")");
ok(i.icon === "linked" && i.word === "Connected", "1. green Connected (" + i.icon + " " + i.word + ")");
await tick();
let c = forCo(CO1);
ok(c && c.icon === "linked", "1. the client of the company open in their Tally: green (" + JSON.stringify(c) + ")");

console.log("== 4. Monu's Tally open with another company than the client's");
await tick();
c = forCo(CO2);
ok(c && c.icon === "waiting" && /Open MADE UP EVENTS LLP in Tally: another company is open in your Tally/.test(c.line) && !/not connected/i.test(c.word + c.line), "4. amber, its own words (" + JSON.stringify(c) + ")");

console.log("== 2. Zeeshan: own bridge heard, their Tally not open");
here(ZEE, MONU, ANS); cfg = { url: "http://127.0.0.1:9104", key: "made-up-key", bridgeId: ZEE.bid }; G.Bridge.st = { state: "down" };
await tick();
i = OB.icon();
ok(OB.ownBridge().id === ZEE.bid, "2. the own bridge is Zeeshan's");
ok(i.icon === "needs" && /Tally is not open in your Windows login/.test(i.line), "2. red, the plain reason (" + i.icon + " " + i.word + " — " + i.line + ")");
await tick();
c = forCo(CO1);
ok(c && c.icon === "needs", "5. the client open in Monu's Tally is never green for Zeeshan: red (" + JSON.stringify(c) + ")");

console.log("== 3. Zeeshan's bridge not heard for 10 minutes");
setDevs(dev("dev-m", "monu", MONU.bid, 9101, ago(0.3), [CO1], true), dev("dev-z", "zeeshan", ZEE.bid, 9104, ago(10), [], false), dev("dev-a", "anshul", ANS.bid, 9111, ago(60 * 24 * 12), [CO2], true));
await tick();
i = OB.icon();
ok(i.icon === "needs" && i.word === "Not connected", "3. red Not connected (" + i.icon + " " + i.word + ")");

console.log("== 6. the member's saved bridge (another login's, silent for days) is never picked over the own one");
here(MONU, ZEE, ANS); cfg = { url: "http://127.0.0.1:9101", key: "", bridgeId: "" }; G.Bridge.st = { state: "off" };
await tick();
ok(OB.ownBridge().id === MONU.bid, "6. Monu's own, not the saved one (" + OB.ownBridge().id + ")");
i = OB.icon();
ok(i.icon === "linked", "6. green (" + i.icon + ")");

console.log("== 8. review: their Tally open but not usable: Needs you, no port on the sign");
const dz = dev("dev-z", "zeeshan", ZEE.bid, 9104, ago(0.3), [], false); dz.info.beat.tallyWhy = "not answering"; dz.info.beat.ports[0].reason = "not answering"; dz.info.beat.ports[0].error = "not answering on 127.0.0.1:9004";
setDevs(dev("dev-m", "monu", MONU.bid, 9101, ago(0.3), [CO1], true), dz);
here(ZEE, MONU);
await tick();
i = OB.icon();
ok(i.icon === "needs" && i.word === "Needs you" && /can’t use it/.test(i.line) && !/\d{4}/.test(i.line), "8. red Needs you, its line without a port (" + i.word + " — " + i.line + ")");

console.log("== 9. review: a bridge that cannot tell whose session asks (sameSession unknown) on a shared computer");
setDevs(dev("dev-m", "monu", MONU.bid, 9101, ago(0.3), [CO1], true), dev("dev-z", "zeeshan", ZEE.bid, 9104, ago(0.3), [], false));
OB.LOCALB.list = [{ bridge: true, version: "2.5.41", sameSession: "unknown", bridgePort: 9101, port: 9101 }];
for (const k of Object.keys(store)) delete store[k];
await tick();
c = forCo(CO1);
ok(OB.ownBridge() && OB.ownBridge().how === "unsure" && c && c.icon === "waiting", "9. its client is never green (" + JSON.stringify(c) + ")");

console.log("== 7. a laptop: no bridge of theirs answers here");
for (const k of Object.keys(store)) delete store[k];
OB.LOCALB.list = []; OB.LOCALB.perm = "granted"; cfg = { url: "http://127.0.0.1:9100", key: "", bridgeId: "" };
await tick();
i = OB.icon();
ok(i.icon === "none" && !/Connected/.test(i.word), "7. grey, nothing of anyone else's (" + i.icon + " " + i.word + ")");
await tick();
ok(forCo(CO1) === null, "7. a client's sign keeps its own words (null)");

console.log(fails ? "\n" + fails + " failure(s)" : "\nall passed");
process.exit(fails ? 1 : 0);
