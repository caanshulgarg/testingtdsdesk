// node tests/run_bridge_ver.mjs - bridgeup (30-Dec-2026): app/src/lib/bridgeVer.js (version by number, old / too old,
// the office's count and rows by login) and lib/pcName.js's login names (migration 303: a name given to a login's code
// stands for "Windows login <code>", else the code as before). Made-up data. Exits 1 on a failure.
const G = globalThis;
G.S = { firm: { id: "firm-test" } };
G.TCloud = { pane: { devices: [] }, localRow: () => null };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => null };
const { vcmp, verState, officeRows, officeCount, cleanName, TOO_OLD } = await import("../app/src/lib/bridgeVer.js");
const { PcName } = await import("../app/src/lib/pcName.js");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("== versions by number");
ok(vcmp("2.5.9", "2.5.46") < 0, "2.5.9 is older than 2.5.46 (not as text)");
ok(vcmp("2.5.46", "2.5.9") > 0, "2.5.46 is newer than 2.5.9");
ok(vcmp("2.5.100", "2.5.46") > 0, "2.5.100 is newer than 2.5.46");
ok(vcmp("2.10.0", "2.9.99") > 0, "2.10.0 is newer than 2.9.99");
ok(vcmp("2.5", "2.5.0") === 0, "2.5 equals 2.5.0");
ok(TOO_OLD === "2.5.3", "too old to work: below 2.5.3 (the existing rule)");
ok(verState("2.5.46", "2.5.46") === "ok" && verState("2.5.47", "2.5.46") === "ok", "the latest or newer: up to date");
ok(verState("2.5.20", "2.5.46") === "old" && verState("2.5.9", "2.5.46") === "old", "older: old (amber, never a block)");
ok(verState("2.5.3", "2.5.46") === "old", "2.5.3 itself is old, not too old");
ok(verState("2.5.2", "2.5.46") === "tooold" && verState("1.15.0", "") === "tooold", "below 2.5.3: too old to work (even with no latest known)");
ok(verState("", "2.5.46") === "" && verState("2.5.20", "") === "" && verState("abc", "2.5.46") === "", "no version or no latest: nothing said");

console.log("== the office's rows and count");
const now = Date.parse("2026-12-30T10:00:00Z"), at = (min) => new Date(now - min * 60000).toISOString();
const B = (user, version, min) => ({ dev: { id: "d1" }, id: "go-" + user, user, version, at: at(min) });
const list = [B("a", "2.5.46", 1), B("b", "2.5.20", 2), B("c", "2.5.9", 3), B("d", "2.5.2", 60), B("e", "2.5.46", 5),
  B("a", "2.5.18", 400),                 // an older bridge of login a: the newest wins
  B("f", "2.5.46", 40 * 24 * 60),        // not heard in 30 days: left out
  B("", "2.5.40", 1)];                   // no label: left out
const label = (b) => (b.user === "b" ? "your login" : b.user ? "Windows login " + b.user.toUpperCase() : "");
const rows = officeRows(list, "2.5.46", label, now);
ok(rows.length === 5, "one row a login, heard in 30 days (" + rows.length + ")");
ok(rows.find((r) => r.label === "Windows login A").version === "2.5.46", "a login on two bridges: its newest one");
ok(rows[0].label === "your login", "your login first");
ok(rows[1].state === "tooold" && rows[2].state === "old", "then too old, then old");
const n = officeCount(rows);
ok(n.ok === 2 && n.old === 2 && n.tooold === 1, "count: 2 up to date, 2 old, 1 too old (" + JSON.stringify(n) + ")");
ok(JSON.stringify(officeCount([])) === JSON.stringify({ ok: 0, old: 0, tooold: 0 }), "no bridges: all zero");
// two logins the owner gave the same name: two rows when keyed by the login (keyOf), one when keyed by the label only
const twin = [B("p", "2.5.46", 1), B("q", "2.5.20", 2)], same = () => "Front desk";
ok(officeRows(twin, "2.5.46", same, now).length === 1, "keyed by label (as before): the two merge");
const kr = officeRows(twin, "2.5.46", same, now, (b) => "lg-" + b.user);
ok(kr.length === 2 && kr.every((r) => r.label === "Front desk") && officeCount(kr).old === 1, "keyed by the login: two rows, both named, one old (" + kr.length + ")");

console.log("== login names (migration 303)");
const dev = { id: "k1", name: "OFFICE \u00b7 ravi", created_at: "2026-01-01T00:00:00Z", info: { computer: "OFFICE", bridges: { "go-1": { computer: "OFFICE", user: "OFFICE\\ravi" } } } };
TCloud.pane.devices = [dev]; TLight.st.all = [dev]; TLight.st.devs = [dev]; PcName.memo = { k: null };
const plain = PcName.login("k1", "OFFICE\\ravi"), code = PcName.lcode("OFFICE\\ravi", "k1");
ok(/^Windows login [A-Z0-9]{5}$/.test(plain) && plain === "Windows login " + code, "no name: the code as today (" + plain + ")");
PcName.loginNames = new Map([[code, "Monu"]]);
ok(PcName.login("k1", "OFFICE\\ravi") === "Monu" && PcName.loginCode("OFFICE\\ravi", "k1") === "Monu", "a name given: shown instead of the code");
ok(PcName.login("k1", "OFFICE\\other") !== "Monu" && /^Windows login /.test(PcName.login("k1", "OFFICE\\other")), "another login keeps its code");
PcName.loginNames = new Map();
ok(PcName.login("k1", "OFFICE\\ravi") === plain, "the name removed: the code again");
ok(cleanName("  Front   desk ") === "Front desk", "a name trimmed, spaces joined");
ok(cleanName("x".repeat(30)) === "x".repeat(30) && cleanName("x".repeat(31)) === null, "at most 30 characters");
ok(cleanName("<b>Monu</b>") === null && cleanName("a\"b") === null && cleanName("a\u0007b") === null && cleanName("a\u202eb") === null, "plain words only (no HTML, quotes, control characters)");
ok(cleanName("") === "", "empty: removes the name");

console.log("== login names: a failed read is asked again");
{
  let asks = 0, fail = true;
  Object.assign(TCloud, { on: () => true, rpc: () => { asks++; return fail ? Promise.reject(new Error("offline")) : Promise.resolve([{ code: "AB123", name: "Monu" }]); } });
  PcName.namesFirm = ""; PcName.namesRetry = 0;
  await PcName.loadNames();
  ok(asks === 1 && PcName.namesFirm === "", "a failed read does not mark the firm loaded (" + PcName.namesFirm + ")");
  await PcName.loadNames();
  ok(asks === 1, "not asked again at once (no storm from each drawing)");
  PcName.namesRetry = 0; fail = false;
  await PcName.loadNames();
  ok(asks === 2 && PcName.namesFirm === "firm-test" && PcName.loginNames.get("AB123") === "Monu", "asked again later: the names come, the firm marked loaded");
  await PcName.loadNames();
  ok(asks === 2, "once loaded: not asked again");
}

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
