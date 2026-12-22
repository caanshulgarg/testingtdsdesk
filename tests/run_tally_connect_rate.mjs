// tally-connect W3: the Tally page's reading speed and W1's row, worked out without a browser.
// node tests/run_tally_connect_rate.mjs
import assert from "node:assert/strict";
import { normRow, sample, rateOf, rateWords, leftOf, entriesOf, mastersCount, fully, tokenFile, okToken } from "../app/src/lib/connectStatus.js";

const row = normRow({ book_id: "b1", client_id: "c1", client_name: "Mehta Foods", company: "Mehta Foods 2026-27", how: "auto", paused: false, device_id: "d1",
  computer: "RAVI-PC", bridge_online: true,
  masters: { ledgers: 412, groups: 38, debtors: 200, creditors: 86, stockItems: null, costCentres: null, voucherTypes: null, readAt: "2026-12-22T10:40:00Z" },
  years: [{ fy: "2026-27", entries: 3912, tallyCount: 6104, state: "reading", pct: 64 }, { fy: "2025-26", entries: 18450, tallyCount: 18450, state: "done", pct: 100 },
    { fy: "2024-25", entries: 0, tallyCount: null, state: "queued", pct: 0 }] });
assert.equal(row.computer, "Tally computer", "never the raw Windows name");
assert.deepEqual(row.masters.map((m) => [m.type, m.count]), [["ledgers", 412], ["groups", 38], ["parties", 286]], "null kinds hidden, parties = debtors + creditors");
assert.equal(mastersCount(row), 736);
assert.equal(entriesOf(row), 22362);
assert.equal(fully(row), false);
assert.equal(leftOf(row), 6104 - 3912, "the year being read; the waiting years are not guessed");
assert.equal(leftOf(normRow({ years: [{ fy: "2026-27", entries: 10, tallyCount: null, state: "reading" }] })), null, "Tally's count unknown: no time left");
assert.equal(leftOf(normRow({ years: [{ fy: "2026-27", entries: 100, tallyCount: 1300, state: "reading" }] })), 1200);

// speed: nothing until 45 s of reads that moved
const t0 = 1_000_000;
sample("k", 1000, t0);
assert.equal(rateOf("k", 1200), null);
sample("k", 1600, t0 + 30_000);
assert.equal(rateOf("k", 1200), null, "under 45 s");
sample("k", 2200, t0 + 60_000);
const r = rateOf("k", 12000);
assert.equal(Math.round(r.perMin), 1200);
assert.equal(r.minLeft, 10);
assert.equal(rateWords(r), "about 1,200 entries/min · about 10 min left");
assert.equal(rateWords({ perMin: 1234, minLeft: null }), "about 1,200 entries/min");
assert.equal(rateWords({ perMin: 50, minLeft: 150 }), "about 50 entries/min · about 2.5 h left");
// a count that went down (a fresh start) drops the older reads
sample("k", 10, t0 + 90_000);
assert.equal(rateOf("k", 0), null);
// reads older than 10 minutes are dropped
sample("w", 0, t0); sample("w", 600, t0 + 60_000); sample("w", 6000, t0 + 12 * 60_000);
assert.equal(rateOf("w", null), null, "only one read left in the window");

assert.equal(tokenFile("FinComBridge-Setup-2.5.40.exe", "0123456789abcdef0123456789abcdef"), "FinComBridge-Setup-2.5.40-0123456789abcdef0123456789abcdef.exe");
assert.ok(/-([0-9a-f]{32})(?: ?\(\d+\))?\.exe$/.test(tokenFile("FinComBridge-Setup-2.5.40.exe", "0123456789abcdef0123456789abcdef")), "the installer's own pattern");
assert.equal(okToken("0123456789ABCDEF0123456789abcdef"), false);
console.log("run_tally_connect_rate: all passed");
