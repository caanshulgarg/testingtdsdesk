// node server/tally-cloud/postbooks_test.mjs (no Deno needed): migration 251's postToBooks rules (postbooks.js)
import assert from "node:assert/strict";
import { booksItems, parts } from "./postbooks.js";

const read = (xml, guid) => xml === "bad" ? null : { voucher: { guid, no: xml.includes("NO") ? "J-1" : "", day: "2026-12-01" }, lines: [[guid, "Rent", -100]] };
const posts = [{ fincomId: "pb-1", xml: "x" }, { fincomId: "pb-2", xml: "x" }, { fincomId: "pb-3", xml: "x" }, { fincomId: "pb-4", xml: "bad" },
               { fincomId: "pb-5", xml: "NO" }, { fincomId: "pb-1", xml: "x" }];
const results = [{ id: "pb1", vchNumber: "R-9" }, { id: "pb-2", wrongCompany: "Other Co" }, { id: "pb-5", vchNumber: "R-10", guid: "abc-00000005" }];
const items = booksItems(posts, results, new Set(["pb-3"]), read);
// wrongCompany never; held never; an unreadable XML skipped; each id once
assert.deepEqual(items.map((x) => x.fid), ["pb-1", "pb-5"]);
// the reply's number when the XML has none (matched in letters and digits); the XML's own number first; the reply's GUID
assert.equal(items[0].vouchers[0].no, "R-9");
assert.equal(items[0].vouchers[0].guid, "fincom:pb-1");
assert.equal(items[1].vouchers[0].no, "J-1");
assert.equal(items[1].vouchers[0].guid, "abc-00000005");
assert.equal(items[1].lines[0][0], "abc-00000005");
// a big report: the results indexed once (20,000 x 20,000 searches would take minutes)
const big = Array.from({ length: 20000 }, (_, i) => ({ fincomId: "b-" + i, xml: "x" }));
const bres = Array.from({ length: 20000 }, (_, i) => ({ id: "b-" + i, vchNumber: "V" + i }));
const t0 = Date.now(), bi = booksItems(big, bres, new Set(), read);
assert.equal(bi.length, 20000); assert.equal(bi[19999].vouchers[0].no, "V19999");
assert.ok(Date.now() - t0 < 2000, "20,000 entries in " + (Date.now() - t0) + " ms");
// parts of 200, in order, nothing lost
const ps = parts(bi, 200);
assert.equal(ps.length, 100); assert.equal(ps[0][0].fid, "b-0"); assert.equal(ps[99][199].fid, "b-19999");
console.log("postbooks: all passed");
