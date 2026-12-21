// node tests/health_test.mjs - next-health (the owner's plan "A new CA firm sees value in 10 minutes", steps 3 and 4).
// 1. healthOf: each source missing -> a "not checked yet" row (its words and button), never a figure or a zero tile;
//    the rows most urgent first (GST overdue, GST due this week, 2B credit, bank, TDS, Suspense, the not-checked last);
//    "All good" only for what was checked and is fine; the count of what needs you leaves the not-checked out.
// 1b. partial books (the first week read after a link): TDS and Suspense "not checked yet", 2B only for the months the books
//    hold, never "All good" on part of the year; TDS "short" per e.short; the GST tile "N due this week"; Counting tiles.
// 2. healthRun / healthNow: what decides "not checked yet" (no GSTIN, no filing known, no 2B, no statement, no books, no
//    balances, part of the year), from the existing calculations (stand-ins here: DueList, ITCF, GST2B, tabCounts,
//    TDSWatch.yearSteps, Audit); worked out once a version of the books: 100 drawings run each calculation once.
// 3. startOf (Getting started): ticks, the current step and its button, "After step n", "Done · m:ss" from sign-up, shown
//    only for a new firm signed in, hidden by its owner or once all 4 are done. Made-up data only.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const H = await import(path.join(SRC, "app/src/lib/health.js"));
const G = await import(path.join(SRC, "app/src/lib/gettingStarted.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("== 1. healthOf");
const ALL = {
  gst: { items: [
    { what: "GSTR-1", per: "Nov-2026", due: "2026-12-11", status: "overdue", late: 10, ref: 1 },
    { what: "GSTR-3B", per: "Nov-2026", due: "2026-12-20", status: "overdue", late: 1, ref: 2 },
    { what: "GSTR-1", per: "Dec-2026", due: "2027-01-11", status: "due", left: 21, ref: 3 },
    { what: "GSTR-3B", per: "Dec-2026", due: "2026-12-26", status: "due", left: 5, ref: 4 }] },
  itc: { n: 17, amount: 241380, span: "Apr-2026 to Nov-2026", ref: { reg: "07", ym: "202611" } },
  bank: { notPosted: 38, ready: 29, name: "HDFC" },
  tds: { parties: 4, amount: 310000, fy: "2026-27" },
  suspense: { amount: 86500, ledgers: 1 },
};
let h = H.healthOf(ALL);
ok(JSON.stringify(h.rows.map((r) => r.id)) === JSON.stringify(["gst-0", "gst-1", "gst-2", "itc", "bank", "tds", "suspense"]), "order: GST overdue, due this week, 2B, bank, TDS, Suspense (%s)".replace("%s", h.rows.map((r) => r.id)));
ok(h.rows[0].title === "GSTR-1 for Nov-2026 is not filed" && h.rows[0].pill === "Was due 11-Dec" && h.rows[1].title === "GSTR-3B for Nov-2026 is not filed", "the longest overdue first (" + h.rows[0].title + ")");
ok(h.rows[2].title === "GSTR-3B for Dec-2026 is not filed" && h.rows[2].pill === "Due 26-Dec" && !h.rows.some((r) => /Dec-2026/.test(r.title) && /GSTR-1/.test(r.title)), "due within the week shown; due in 21 days not");
ok(h.rows.find((r) => r.id === "itc").title === "₹2,41,380 of input credit is in 2B but not in the books" && /17 supplier bills/.test(h.rows.find((r) => r.id === "itc").sub), "2B: the amount in Indian digits and the bills");
ok(h.rows.find((r) => r.id === "bank").title === "38 bank lines are not in Tally" && /29 already have a ledger/.test(h.rows.find((r) => r.id === "bank").sub), "bank lines");
ok(h.rows.find((r) => r.id === "tds").title === "TDS may be missing for 4 parties" && /₹3,10,000/.test(h.rows.find((r) => r.id === "tds").sub), "TDS");
ok(h.rows.find((r) => r.id === "suspense").title === "₹86,500 is sitting in Suspense", "Suspense");
ok(h.need === 7 && h.good.length === 0, "need 7, nothing all good");
ok(JSON.stringify(h.tiles.map((t) => [t.k, t.n])) === JSON.stringify([["gst", "2 not filed"], ["itc", "₹2,41,380"], ["bank", "38"], ["tds", "4 parties"]]), "tiles (" + JSON.stringify(h.tiles.map((t) => t.n)) + ")");
ok(h.rows.every((r) => r.btn && r.go && r.go[0]), "every row has a button to its screen");
ok(JSON.stringify(h.rows.map((r) => r.go[0])) === JSON.stringify(["gst-return", "gst-return", "gst-return", "itc", "bank", "tds", "ledgers"]), "the buttons' screens");

for (const [k, why, btn] of [["gst", "portal", "Connect GST portal"], ["gst", "gstin", "Open GST"], ["itc", "2b", "Bring in 2B"], ["itc", "gstin", "Open GST"], ["bank", "statement", "Upload statement"], ["tds", "books", "Open Tally"], ["suspense", "balances", "Open From Tally"]]) {
  const f = Object.assign({}, ALL, { [k]: { missing: why } }), x = H.healthOf(f);
  const r = x.rows.find((y) => y.id === k + "-unchecked"), t = x.tiles.find((y) => y.k === k);
  ok(r && r.unchecked && r.pill === "Not checked yet" && /not checked yet$/.test(r.title) && r.btn === btn && r.sub === H.NOT_CHECKED[k][why][0]
     && x.rows[x.rows.length - 1] === r && !x.rows.some((y) => y.id === k || y.id.startsWith(k + "-") && !y.unchecked)
     && (k === "suspense" || (t && t.unchecked && t.n === "Not checked yet" && !/\d/.test(t.n))), k + " " + why + " missing: a 'not checked yet' row last (" + (r && r.sub) + "), no figure");
}
h = H.healthOf({ gst: { missing: "portal" }, itc: { missing: "2b" }, bank: { missing: "statement" }, tds: { missing: "books" }, suspense: { missing: "balances" } });
ok(h.need === 0 && h.rows.length === 5 && h.rows.every((r) => r.unchecked) && h.good.length === 0 && h.tiles.every((t) => t.unchecked), "everything missing: 5 not-checked rows, nothing needs you, no All good, no figures");
ok(JSON.stringify(h.rows.map((r) => r.id)) === JSON.stringify(["gst-unchecked", "itc-unchecked", "bank-unchecked", "tds-unchecked", "suspense-unchecked"]), "not-checked rows in the board's order");
h = H.healthOf({ gst: { items: [] }, itc: { n: 0, amount: 0 }, bank: { notPosted: 0, ready: 0 }, tds: { parties: 0, amount: 0 }, suspense: { amount: 0, ledgers: 0 } });
ok(h.need === 0 && h.rows.length === 0 && h.good.length === 5 && h.tiles.find((t) => t.k === "gst").n === "All filed", "all checked and fine: All good x5 (" + h.good.join("; ") + ")");
h = H.healthOf({ bank: { wait: true }, gst: { missing: "portal" } });
ok(h.tiles.find((t) => t.k === "bank").wait && !h.rows.some((r) => r.id.startsWith("bank")), "bank being counted: a waiting tile, no row and no figure");
ok(H.healthOf({ gst: { missing: "error", why: "Could not be worked out just now." } }).rows[0].sub === "Could not be worked out just now.", "a source that failed says so, as not checked");

console.log("== 1b. partial books, wording, tiles");
ok(H.healthOf({ gst: { items: [{ what: "GSTR-3B", per: "Dec-2026", due: "2026-12-26", status: "due", left: 5 }] } }).tiles[0].n === "1 due this week", "GST tile: unfiled due this week is '1 due this week', not All filed");
ok(!H.healthOf({ gst: { items: [{ what: "GSTR-3B", per: "Dec-2026", due: "2026-12-26", status: "due", left: 5 }] } }).good.length, "   and no All good for GST");
h = H.healthOf({ tds: { parties: 2, short: 2, amount: 5000, fy: "2026-27" } });
ok(h.rows[0].title === "TDS may be short for 2 parties" && /with TDS short of the rate/.test(h.rows[0].sub), "TDS: all short deducted -> 'short' (" + h.rows[0].title + ")");
h = H.healthOf({ tds: { parties: 3, short: 1, amount: 5000, fy: "2026-27" } });
ok(h.rows[0].title === "TDS may be missing or short for 3 parties" && /1 short deducted/.test(h.rows[0].sub), "TDS: a mix -> 'missing or short'");
h = H.healthOf({ tds: { parties: 0, amount: 0, part: "14-Dec-2026 to 21-Dec-2026" } });
ok(!h.good.length, "TDS on part of the year, none found: never All good");
h = H.healthOf({ tds: { parties: 1, amount: 9000, part: "14-Dec-2026 to 21-Dec-2026" } });
ok(/in the books read so far \(14-Dec-2026 to 21-Dec-2026\)/.test(h.rows[0].sub), "TDS found on part of the year: says the period read");
for (const k of ["tds", "suspense"]) { const x = H.healthOf({ [k]: { missing: "partial", why: "Only 14-Dec-2026 to 21-Dec-2026 is read from Tally so far." } });
  ok(x.rows[0].unchecked && /not checked yet/.test(x.rows[0].title) && /14-Dec-2026/.test(x.rows[0].sub) && !x.good.length, k + " partial: not checked yet, with the period read"); }
h = H.healthOf({ itc: { n: 0, amount: 0, rest: 17, restSpan: "Apr-2026 to Nov-2026" } });
ok(h.rows[0].id === "itc-rest" && h.rows[0].unchecked && /17 bills not checked yet/.test(h.rows[0].title) && !h.good.length && h.tiles[0].n === "Not checked yet", "2B months the books don't hold: not checked yet, not ₹0, not All good");
h = H.healthOf({ itc: { n: 2, amount: 300, span: "Dec-2026", rest: 15, restSpan: "Apr-2026 to Nov-2026" } });
ok(h.rows.map((r) => r.id).join() === "itc,itc-rest" && h.tiles[0].n === "₹300" && h.need === 1, "2B: the months held counted, the rest not checked (" + h.rows.map((r) => r.id) + ")");
h = H.healthOf({ gst: { wait: true }, itc: { wait: true }, tds: { wait: true }, suspense: { wait: true }, bank: { wait: true } });
ok(h.counting && h.rows.length === 0 && h.tiles.length === 4 && h.tiles.every((t) => t.wait), "being worked out: four Counting tiles, no rows, no figures");
h = H.healthOf({ bank: { missing: "error", why: "The bank statement could not be read: offline.", btn: "Try again", go: ["retry-bank"] } });
ok(h.rows[0].btn === "Try again" && h.rows[0].go[0] === "retry-bank" && /could not be read/.test(h.rows[0].sub), "a statement that failed to read: plain words and Try again, not Counting forever");
// coverOf: what the books in the browser cover
const C = H.coverOf;
ok(C({ from: "20261214", to: "20261221", fyStart: "20260401", bookFrom: "20260401", pct: null }).partial, "cover: the last week only -> partial");
ok(!C({ from: "20260401", to: "20261221", fyStart: "20260401", bookFrom: "20260401", pct: 100 }).partial, "cover: the whole year read -> whole");
ok(C({ from: "20260401", to: "20261221", fyStart: "20260401", pct: 62 }).partial, "cover: the cloud still reading (62%) -> partial");
ok(!C({ from: "20260920", to: "20261221", fyStart: "20260401", bookFrom: "20260915", pct: null }).partial, "cover: a company that started in September, read from its start -> whole");
ok(!C({ from: "20260420", to: "20261221", fyStart: "20260401", pct: null }).partial, "cover: a quiet first fortnight -> whole (a month's grace)");
ok(C({}).partial && H.coverWords(C({ from: "20261214", to: "20261221" })) === "14-Dec-2026 to 21-Dec-2026", "cover: no entries -> partial; the words");

console.log("== 2. healthRun / healthNow (stand-ins for FinCom's own calculations)");
const co = { id: "c1", name: "Demo Traders", gstin: "07AABCD1234E1Z2" };
const WHOLE = { from: "20260401", to: "20261221", partial: false }, WEEK = { from: "20261214", to: "20261221", partial: true };
const N = {};
const count = (k, fn) => (...a) => { N[k] = (N[k] || 0) + 1; return fn(...a); };
const setup = (b, more) => {
  globalThis.S = { books: Object.assign({ cid: "c1", vouchers: [{ date: "20261201" }] }, b), bank: null, companies: { c1: co } };
  globalThis.GSTR = { gstins: (x) => (x.noGst ? [] : ["07AABCD1234E1Z2"]), label: (ym) => ym };
  globalThis.GSTAPI = { live: () => null };
  globalThis.DueList = { keyOf: (x) => String((x.vouchers || []).length), warm: async () => {}, forClient: count("due", () => [{ kind: "gst", what: "GSTR-3B", per: "Nov-2026", gstin: "07AABCD1234E1Z2", due: "2026-12-20", status: "overdue", late: 1 }, { kind: "tds", status: "overdue" }, { kind: "gst", optional: true, status: "due" }]) };
  globalThis.GST2B = { all2b: () => [] };
  globalThis.ITCF = { rows: count("itc", () => [{ kind: "2b", tm: "202611", pTax: { igst: 100, cgst: 0, sgst: 0, cess: 0 } }, { kind: "2b", tm: "202610", pTax: { igst: 50 } }, { kind: "2b", tm: "202612", pTax: { igst: 30 } }, { kind: "2b", fixed: "x", tm: "202612", pTax: { igst: 999 } }, { kind: "pair", pTax: { igst: 5 } }, { kind: "2b", open: false, tm: "202612", pTax: { igst: 7 } }]) };
  globalThis.tabCounts = () => ({ review: 3, ready: 2 }); globalThis.curStmt = () => ({ bank: "HDFC" });
  globalThis.fyOf = () => "2026-27";
  globalThis.TDSWatch = { yearSteps: count("tds", function* () { yield; yield; return [{ over: true, due: 5000, uncovered: 100000 }, { over: true, due: 9000, uncovered: 210000, short: true }, { over: true, due: 0.5, uncovered: 3 }, { over: false, due: 0, uncovered: 0 }]; }) };
  globalThis.Audit = { today: () => "20261221", fyStart: () => "20260401", balances: count("bal", () => ({ ok: false })), suspense: () => [] };
  Object.assign(globalThis, more || {});
};
setup({});
let f = await H.healthRun(co, S.books, WHOLE);
ok(f.gst.missing === "portal", "GST: no portal and no return on record -> not checked (portal)");
ok(f.itc.missing === "2b", "2B: none brought in -> not checked (2b)");
ok(f.tds.parties === 2 && f.tds.amount === 310000 && f.tds.short === 1, "TDS: the year in steps, TDSWatch.missed's rule (over, due >= 1); short counted");
ok(f.suspense.missing === "balances", "Suspense: balances not read -> not checked");
ok(H.bankFact(co).wait === true, "bank: not read yet -> being counted (no figure)");
setup({ portalFiled: { "07|r1|202610": { dof: "11-11-2026" } } }, { GST2B: { all2b: () => [{ ym: "202611" }] } });
S.bank = { cid: "c1", loading: false, stmts: [{ id: "s1" }], cur: "s1", rowsOf: "s1", rows: [] };
globalThis.Audit.balances = () => ({ ok: true, at: () => ({ "Suspense A/c": -86500, Cash: 10 }) }); globalThis.Audit.suspense = (bal) => Object.entries(bal).filter(([l]) => /SUSPENSE/i.test(l));
f = await H.healthRun(co, S.books, WHOLE);
ok(f.gst.items && f.gst.items.length === 1 && f.gst.items[0].what === "GSTR-3B", "GST: a return on record -> the due list's GST returns not filed (optional and TDS left out)");
ok(f.itc.n === 3 && f.itc.amount === 180 && f.itc.span === "202610 to 202612" && f.itc.ref.ym === "202612" && f.itc.rest === 0, "2B, books whole: open 'in 2B, not in books' lines (fixed, matched, decided left out)");
ok(H.bankFact(co).notPosted === 5 && H.bankFact(co).ready === 2 && H.bankFact(co).name === "HDFC", "bank: To review + Ready to post of the latest statement");
ok(f.suspense.amount === 86500 && f.suspense.ledgers === 1, "Suspense: the Audit's rule on Tally's balances");
f = await H.healthRun(co, S.books, WEEK);
ok(f.itc.n === 1 && f.itc.amount === 30 && f.itc.rest === 2 && f.itc.restSpan === "202610 to 202611", "2B, the last week read: only Dec counted, Oct-Nov not checked");
ok(f.suspense.missing === "partial" && /14-Dec-2026 to 21-Dec-2026/.test(f.suspense.why), "Suspense, part of the year: not checked (" + f.suspense.why + ")");
ok(f.tds.parties === 2 && /14-Dec-2026/.test(f.tds.part), "TDS found on the week: shown with the period read");
setup({ portalFiled: { "07|r1|202610": {} } }, { TDSWatch: { yearSteps: function* () { return []; } } });
f = await H.healthRun(co, S.books, WEEK);
ok(f.tds.missing === "partial", "TDS, the week read and nothing found: not checked (never 'None')");
setup({ gstVault: [{ reg: "07", per: "202610" }] }, { GSTAPI: { live: () => ({}) } });
ok((await H.healthRun(co, S.books, WHOLE)).gst.items.length === 1, "GST: the portal connected counts as known");
setup({ noGst: true, vouchers: [] });
S.bank = { cid: "c1", loading: false, stmts: [], rows: [] };
f = await H.healthRun(co, S.books, WHOLE);
ok(f.gst.missing === "gstin" && f.itc.missing === "gstin" && H.bankFact(co).missing === "statement" && f.tds.missing === "books", "no GSTIN, no statement, no books: each not checked");
S.bank.failed = "offline";
ok(H.bankFact(co).go[0] === "retry-bank", "bank read failed: Try again");
setup({}, { DueList: { keyOf: () => "1", forClient: () => { throw new Error("boom"); } } });
S.books.gstFiled = { "07": { "202610": { r1: "2026-11-11" } } };
ok((await H.healthRun(co, S.books, WHOLE)).gst.missing === "error", "a calculation that throws: 'could not be worked out', never a zero");
// healthNow: once a version, never per drawing
setup({ portalFiled: { "07|r1|202610": {} } }, { GST2B: { all2b: () => [{ ym: "202611" }] } }); H.healthForget();
Object.keys(N).forEach((k) => { N[k] = 0; });
let draws = 0; const draw = () => { draws++; };
let got = null; for (let i = 0; i < 50; i++) got = H.healthNow(co, S.books, WHOLE, draw);
ok(got === null, "first drawings: null (Counting…) while worked out behind the page");
await new Promise((r) => setTimeout(r, 30));
for (let i = 0; i < 50; i++) got = H.healthNow(co, S.books, WHOLE, draw);
ok(got && got.gst.items.length === 1 && N.due === 1 && N.itc === 1 && N.tds === 1 && draws === 1, "100 drawings: each calculation ran ONCE, one drawing told (" + JSON.stringify(N) + ", draws " + draws + ")");
S.books.vouchers.push({ date: "20261220" });
H.healthNow(co, S.books, WHOLE, draw); await new Promise((r) => setTimeout(r, 30));
ok(N.due === 2 && N.tds === 2, "a new version of the books (an entry added): worked out again, once");
const b0 = S.books; S.books = Object.assign({}, b0, { cid: "c1" });
H.healthNow(co, b0, WHOLE, draw); await new Promise((r) => setTimeout(r, 30));
ok(N.due === 2, "the books changed under a run (another client opened): its answer dropped");
globalThis.S = { books: null };

console.log("== 3. startOf (Getting started)");
const UP = "2026-12-21T05:00:00Z", at = (s) => new Date(Date.parse(UP) + s * 1000).toISOString(), NOW = Date.parse(UP) + 600000;
let s = G.startOf({ firm: { done: true, at: at(40), words: "Garg & Co, Delhi" }, bridge: { done: true, at: at(135) }, linked: { done: false, todo: "We found 2 companies open in Tally." }, health: { done: false }, signedUp: UP, now: NOW, cloud: true });
ok(s.n === 2 && s.show, "2 of 4 done: shown");
ok(s.steps[0].when === "Done · 0:40" && s.steps[1].when === "Done · 2:15", "done times from sign-up (" + s.steps[0].when + ", " + s.steps[1].when + ")");
ok(s.steps[2].now && s.steps[2].btn === "Choose company" && s.steps[2].sub === "We found 2 companies open in Tally." && !s.steps[3].now && s.steps[3].after === "After step 3" && !s.steps[3].btn, "step 3 is now, with its button; step 4 after step 3");
s = G.startOf({ firm: { done: false }, bridge: { done: false }, linked: { done: false }, health: { done: false }, cloud: true, now: NOW });
ok(s.n === 0 && s.show && s.steps[0].now && s.steps[0].btn === "Fill in firm details" && s.steps[1].after === "After step 1" && s.steps[2].after === "After step 2", "nothing done: step 1 now (" + s.steps.map((x) => x.btn || x.after) + ")");
s = G.startOf({ firm: { done: true }, bridge: { done: false }, linked: { done: false }, health: { done: false }, cloud: true, now: NOW });
ok(s.steps[0].when === "Done" && s.steps[1].btn === "Download bridge", "no sign-up time known (no 266): plain Done; next Download bridge");
s = G.startOf({ firm: { done: true }, bridge: { done: true }, linked: { done: true }, health: { done: false }, cloud: true, now: NOW, signedUp: UP });
ok(s.steps[3].btn === "See health check" && s.show, "step 4: See health check");
const four = { firm: { done: true }, bridge: { done: true }, linked: { done: true }, health: { done: true }, cloud: true, now: NOW, signedUp: UP };
ok(G.startOf(four).n === 4 && !G.startOf(four).show, "all 4 done: hidden");
const two = { firm: { done: true }, bridge: { done: true }, linked: { done: false }, health: { done: false }, cloud: true, now: NOW, signedUp: UP };
ok(!G.startOf(Object.assign({}, two, { hidden: true })).show, "hidden by the owner: not shown");
ok(!G.startOf(Object.assign({}, two, { cloud: false })).show, "not signed in to FinCom's cloud: not shown");
ok(!G.startOf(Object.assign({}, two, { signedUp: "2026-10-01T00:00:00Z" })).show, "a firm that signed up over 30 days ago: not shown");
ok(G.startOf(Object.assign({}, two, { signedUp: "" })).show && !G.startOf(Object.assign({}, two, { signedUp: "", linked: { done: true } })).show, "sign-up unknown: shown until a company is linked");
ok(G.sinceWords(at(3 * 3600 + 5 * 60), UP) === "3 h 05 min" && G.sinceWords(at(5 * 86400), UP) === "5 days" && G.sinceWords("", UP) === "", "sinceWords: hours, days, unknown");

console.log(fails ? "\n" + fails + " failed" : "\nall passed");
process.exit(fails ? 1 : 0);
