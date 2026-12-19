// node tests/parked_list_test.mjs - FinCom Bridge 2.5.39 (next-parked-read, migration 259): Tally's parked entries as
// tally-ingest takes them (parkedPart) and the line beside a held entry (parkedLine, parkedSummary), with made-up marks.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const P = await import(path.join(SRC, "server/_shared/parkedlist.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("1. what tally-ingest takes");
const rows = [["bk7Ab12", "Voucher No. is missing", "20261205", "Receipt", "", "g-1"], ["pay-99.x", "Referenced master is missing", "20261206", "Payment", "17", "g-2"], "not a row"];
const NOW = Date.parse("2026-12-19T21:00:00Z");
const a = P.parkedPart({ at: "20261219", read_at: "2026-12-19T20:00:00Z", ok: true, form: 1, rows: [...rows, ["", "Referenced master is missing", "20261207", "Journal", "3", "g-3"]], unmarked: 2 }, NOW);
ok(a && a.day === "2026-12-19" && a.ok && a.form === 1 && a.rows.length === 2 && a.rows[1][0] === "pay99x" && !a.more && a.unmarked === 2 && a.readAt === "2026-12-19T20:00:00.000Z", "a list: day, read_at, form, rows (marks folded), the unmarked count");
ok(!JSON.stringify(a.rows).includes("g-3"), "a row without a FinCom mark is never taken (a count only)");
ok(P.parkedPart({ at: "20261219", read_at: "2027-01-01T00:00:00Z", ok: true, form: 0, rows: [] }, NOW).readAt === null && P.parkedPart({ at: "20261219", ok: true, form: 0, rows: [] }, NOW).readAt === null, "a read_at ahead, or none: null (the time received kept)");
ok(P.parkedPart({ at: "20261219", ok: true, form: 2, rows: [] }) === null && P.parkedPart({ at: "20261219", ok: true, form: 0, rows: [], unmarked: -1 }) === null, "form 2 (plain ErrorVouchers, dropped), a negative count: refused");
const c = P.parkedPart({ at: "20261219", ok: false, why: "Tally can't list parked entries here: form 2: Tally gave no such list" });
ok(c && c.ok === false && c.rows.length === 0 && c.why.startsWith("Tally can't list"), "\"can't list here\"");
ok(P.parkedPart({ at: "20261319", ok: true, form: 0, rows: [] }) === null && P.parkedPart({ at: "20261219", ok: true, form: 3, rows: [] }) === null &&
   P.parkedPart({ at: "20261219", ok: true, form: 0, rows: new Array(2001).fill(["m"]) }) === null && P.parkedPart({ at: "20261219", form: 0, rows: [] }) === null, "not a day, no such form, over 2,000, no ok: refused");

console.log("2. the line beside a held entry (India time)");
const list = { read_at: "2026-12-19T20:00:00Z", ok: true, items: a.rows, more: false };   // 20:00 UTC = 01:30 IST on 20-Dec
ok(P.parkedLine("bk7Ab12", list, P.entryMovedAt({ sent_at: "2026-12-05T10:00:00Z", queued_at: "2026-12-05T09:00:00Z", changed_at: "2026-12-06T10:00:00Z" })) === "Seen parked in Tally’s Import Exceptions on 20-Dec-2026: Voucher No. is missing.", "seen, with Tally's error type, IST date");
ok(P.parkedLine("TDSDesk:pay99x", list, null) === "Seen parked in Tally’s Import Exceptions on 20-Dec-2026: Referenced master is missing.", "matched by FinCom mark, folded");
ok(P.parkedLine("zz404", list, "2026-12-05T10:00:00Z") === "Not in Tally’s parked list on 20-Dec-2026.", "not in the list");
ok(P.parkedLine("zz404", { ...list, more: true }, null) === "", "a list cut at 2,000: never \"not in\"");
ok(P.parkedLine("zz404", list, "2026-12-19T21:00:00Z") === "", "a list read before the entry was sent: nothing said");
ok(P.parkedLine("bk7Ab12", list, P.entryMovedAt({ sent_at: "2026-12-05T10:00:00Z", changed_at: "2026-12-19T20:30:00Z" })) === "", "changed after the read (its changed_at): nothing said");
ok(P.parkedLine("bk7Ab12", list, P.entryMovedAt({ queued_at: "2026-12-19T20:01:00Z" })) === "", "queued again after the read: nothing said");
ok(P.entryMovedAt({}) === 0 && P.entryMovedAt({ sent_at: "x", changed_at: "2026-12-01T00:00:00Z" }) === Date.parse("2026-12-01T00:00:00Z"), "entryMovedAt: the latest known time");
ok(P.parkedLine("zz404", { read_at: "2026-12-19T05:00:00Z", ok: false, items: [] }, null) === "This Tally can't show FinCom its parked entries; check Alt+O (Import) › Exceptions.", "can't list here");
ok(P.parkedLine("bk7Ab12", null, null) === "" && P.parkedLine("", list, null) === "", "no list, no mark: nothing");
ok(P.parkedLine("bk7Ab12", { read_at: "2026-12-19T05:00:00Z", ok: true, items: [["bk7Ab12", "", "", "", "", ""]] }, null) === "Seen parked in Tally’s Import Exceptions on 19-Dec-2026.", "no error type: the line without it");

console.log("3. a card's lines");
const s = P.parkedSummary(["Not in Tally’s parked list on 20-Dec-2026.", "", "Not in Tally’s parked list on 20-Dec-2026.", "Seen parked in Tally’s Import Exceptions on 20-Dec-2026: Voucher No. is missing."]);
ok(s === "2 entries: Not in Tally’s parked list on 20-Dec-2026. Seen parked in Tally’s Import Exceptions on 20-Dec-2026: Voucher No. is missing.", "each line once, counted: " + s);
ok(P.parkedSummary([]) === "", "nothing to say");

console.log(fails ? "\nFAILED: " + fails : "\nPASSED: 0 failures");
process.exit(fails ? 1 : 0);
