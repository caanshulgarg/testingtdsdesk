// node tests/run_clientbooks_status.mjs - Clients' books (v4, 30-Dec-2026): app/src/lib/cbStatus.js maps every row state of
// the Tally page (parts/TallySimple.jsx pageOf / mastersPage) and a Zoho Books connection to ONE of the 5 status words, its
// short detail and its one button; the chips' counts and the list's order. Made-up data. Exits 1 on a failure.
const { statusOf, WORDS, CHIPS, chipCounts, inChip, byNeed, short } = await import("../app/src/lib/cbStatus.js");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const is = (pg, x, st, act, det) => { const s = statusOf(pg, x); const good = s.st === st && s.act === act && (det === undefined || (det instanceof RegExp ? det.test(s.det) : s.det === det));
  ok(good, JSON.stringify(pg) + (x ? " " + JSON.stringify(x) : "") + " -> " + WORDS[st] + " / " + (act || "no button") + " (" + JSON.stringify(s) + ")"); };

console.log("== every pageOf state");
is({ kind: "need", say: "Choose the company", btn: "none" }, {}, "need", "pick", "Two Tally companies match — pick one");
is({ kind: "ok", say: "Connected", btn: "update" }, {}, "ok", "check", "");
is({ kind: "ok", say: "Read 10:42 in another Tally", btn: "update" }, {}, "ok", "check");          // the data's own line (farLine)
is({ kind: "reading", say: "Reading from Tally", btn: "none", why: "120 of 400 ledgers" }, {}, "reading", "", /ledgers/);
is({ kind: "reading", say: "Connected", btn: "update", why: "Coming in now" }, {}, "reading", "", /entries/);
is({ kind: "waiting", say: "Waiting", btn: "again", label: "Check again" }, {}, "open", "check", /open it in Tally/);
is({ kind: "waiting", say: "Waiting", btn: "update" }, {}, "wait", "", "Waiting its turn to read");   // (review: never "Reading" while it only waits)
is({ kind: "away", say: "Not open in Tally", btn: "again" }, {}, "open", "check", "Not open in Tally anywhere");
is({ kind: "away", say: "Not open in Tally on the server", btn: "again" }, {}, "open", "check");
is({ kind: "away", say: "Not connected", btn: "again" }, {}, "open", "check", /No FinCom Bridge/);
is({ kind: "stuck", say: "Not reading", btn: "again" }, {}, "need", "read", "Nothing came from Tally — read again");
is({ kind: "need", say: "Entries missing", btn: "update" }, {}, "need", "read", "Entries missing — read again");
is({ kind: "need", say: "Opening balances differ", btn: "update" }, {}, "need", "fix", "Opening balances differ");
is({ kind: "need", say: "Needs you", why: "Ledgers not in FinCom yet: press Update from Tally.", btn: "update" }, {}, "need", "read", "Ledgers not in FinCom yet: press Update from…");
is({ kind: "need", say: "Needs you", why: "", btn: "update" }, {}, "need", "read", "See what to do");
is({ kind: "free", say: "Not linked", btn: "link" }, {}, "none", "link", "Choose where their books are");
is({ kind: "free", say: "Not linked", btn: "link" }, { found: "MADE-UP  CO" }, "none", "link", "Found in Tally: “MADE-UP CO” — link it");
is({ kind: "open", say: "Open in Tally · not linked", btn: "connect" }, {}, "none", "link", "Open in your Tally — link it");
is({ kind: "company", say: "Open in Tally · not linked", btn: "link" }, {}, "none", "link");
is({ kind: "ok", say: "Connected", btn: "update" }, { run: true }, "reading", "");                // a read of it going now
is({ kind: "free" }, { run: true }, "none", "link");                                               // (never Reading while not linked)
is({ kind: "need", say: "Choose the company" }, { run: true }, "need", "pick");
is({ kind: "ok", btn: "update" }, { pick: true }, "need", "pick");
is(undefined, {}, "none", "link");

console.log("== review FIX (30-Dec): Reading only when truly reading; Up to date only when read");
const R = { kind: "reading", say: "Connected", btn: "update", why: "" };
is(R, {}, "wait", "", "Not read yet");                                                             // idle "Not yet", nothing to do: grey
is(R, { syncing: true }, "reading", "");
is({ kind: "reading", say: "Reading from Tally", btn: "none", why: "" }, {}, "reading", "", /ledgers/);    // mastersPage: the masters' read going                                                           // the ledgers coming in now
is(R, { going: true }, "reading", "");                                                             // a pull going
is(R, { run: true }, "reading", "");
is(R, { todo: "Press Bring masters: the ledgers are not in FinCom yet." }, "need", "read", /^Press Bring masters/);
is(R, { todo: "Nothing to do" }, "wait", "", "Not read yet");
is({ kind: "ok", btn: "update" }, { paused: true }, "need", "resume", "Reading paused — resume it");  // a paused pull: its own button
is(R, { paused: true }, "need", "resume");
is({ kind: "waiting", say: "Waiting", btn: "update" }, { paused: true }, "need", "resume");
// pageOf's kind "ok" for a login with no bridge of its own (o.setup): only Up to date when it really is
const F = { kind: "ok", say: "Read 10:42 in another Tally", btn: "update" };
is(F, { last: "2026-12-30T05:00:00Z", lw: "Yes", ew: "Yes" }, "ok", "check");
is(F, { last: "2026-12-30T05:00:00Z", lw: "No" }, "need", "read", "Nothing came from Tally — read again");
is(F, { last: "2026-12-30T05:00:00Z", ew: "No" }, "need", "read", "Entries missing — read again");
is(F, { last: "2026-12-30T05:00:00Z", need: true, todo: "Opening balances need a look" }, "need", "read", "Opening balances need a look");
is(F, { last: "" }, "wait", "", "Not read yet");
// (bug 31-Dec: read before, entries still "Not yet" in Tally showed Up to date)
is(F, { last: "2026-12-30T05:00:00Z", lw: "Yes", ew: "Not yet" }, "wait", "", "Entries not read yet");
is(F, { last: "2026-12-30T05:00:00Z", lw: "Not yet", ew: "Not yet" }, "wait", "", "Ledgers not read yet");
is(F, { last: "2026-12-30T05:00:00Z", lw: "Yes", ew: "Not yet", going: true }, "reading", "", "Reading entries from Tally");
is(F, { last: "2026-12-30T05:00:00Z", lw: "Not yet", syncing: true }, "reading", "", "Reading ledgers from Tally");
is(F, { last: "2026-12-30T05:00:00Z", lw: "Yes", ew: "Not yet", need: true, todo: "Opening balances need a look" }, "need", "read");
is(F, { last: "2026-12-30T05:00:00Z", lw: "Yes", ew: "Yes", need: false, todo: "Nothing to do" }, "ok", "check", "");   // genuinely up to date stays so
ok(WORDS.wait === "● Waiting" && chipCounts(["wait", "reading"]).need === 0 && chipCounts(["wait"]).ok === 0 && chipCounts(["wait"]).all === 1, "Waiting: grey, counted in All only");

console.log("== Zoho Books (never Open in Tally)");
is(null, { zoho: { status: "connected" } }, "ok", "check", "");
is(null, { zoho: {} }, "ok", "check");                                                              // a Zoho book, its connection not read yet
is(null, { zoho: { status: "needs_sign_in" } }, "need", "signin", "Zoho sign-in ended — sign in again");
is(null, { zoho: { status: "connected", error: "Zoho said the organisation was not found for this sign in" } }, "need", "fix", /^Zoho Books: /);
const z = ["connected", "needs_sign_in", "disconnected"].map((s) => statusOf(null, { zoho: { status: s } }).st);
ok(!z.includes("open") && !z.includes("reading") && !z.includes("wait"), "a Zoho client never says Open in Tally or Reading (" + z + ")");

console.log("== words, chips, order");
ok(Object.keys(WORDS).length === 6 && WORDS.ok === "✓ Up to date" && WORDS.reading === "↻ Reading" && WORDS.open === "● Open in Tally" && WORDS.need === "! Needs you" && WORDS.none === "✕ Not linked", "the 5 words");
ok(CHIPS.map((c) => c[1]).join(" · ") === "All · Needs you · Up to date · Not linked", "the 4 chips");
const sts = ["ok", "ok", "reading", "open", "need", "need", "none"];
ok(JSON.stringify(chipCounts(sts)) === JSON.stringify({ all: 7, need: 3, ok: 2, none: 1 }), "counts: Needs you is red and amber; Reading only in All (" + JSON.stringify(chipCounts(sts)) + ")");
ok(inChip("open", "need") && inChip("need", "need") && !inChip("reading", "need") && !inChip("reading", "ok") && inChip("reading", "all"), "a chip keeps its rows");
const L = [{ name: "beta", st: "none" }, { name: "Alpha", st: "ok" }, { name: "zed", st: "need" }, { name: "Mid", st: "open" }, { name: "able", st: "none" }, { name: "Kay", st: "reading" }].sort(byNeed);
ok(L.map((x) => x.name).join(",") === "Mid,zed,Alpha,Kay,able,beta", "Needs you first (A–Z), then the linked A–Z, Not linked last A–Z (" + L.map((x) => x.name) + ")");
ok(short("one two three four five six seven eight nine") === "one two three four five six seven eight…" && short("Done.") === "Done", "detail: at most 8 words");

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
