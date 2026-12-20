// node tests/fix_post_test.mjs - next-fix-and-post: the reason -> fix of "Fix and post" (app/src/lib/fixPost.js), with
// made-up register records: missing ledgers grouped by name (biggest first), and Post now never offered for an entry Tally
// kept or never answered until Check Tally (asked after it was held) did not find it.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const F = await import(path.join(SRC, "app/src/lib/fixPost.js"));
const N = await import(path.join(SRC, "app/src/lib/notThrough.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const reg = (state, words, more) => Object.assign({ fincom_id: "f-" + Math.random().toString(36).slice(2), state, tally_words: words, job_id: "j1", changed_at: "2026-12-18T05:00:00Z" }, more || {});
const it = (g) => ({ id: g.fincom_id, kind: "bank", p: N.problem(g, "c1", Date.parse("2026-12-18T06:00:00Z")) });
const ML = (n) => "Tally's reply: created 0 of 1, exceptions 1: Ledger '" + n + "' does not exist!";

console.log("1. reason -> fix");
ok(F.fixKind("missing_ledger") === "ledger" && F.fixKind("exception_no_reason") === "bridge" && F.fixKind("voucher_no_missing") === "bridge", "ledger, voucher number");
ok(F.fixKind("company_not_open") === "open" && F.fixKind("bridge_off") === "open", "Tally / company / bridge not open");
ok(F.fixKind("duplicate_guard") === "check" && F.fixKind("not_finished") === "check" && F.fixKind("partial_batch") === "check", "outcome not known: check");
ok(F.fixKind("gst_details") === "entry" && F.fixKind("whatever") === "entry", "the rest: the entry (the table's own button)");

console.log("2. groups: one card a missing ledger, biggest first");
const items = [it(reg("needs_review", ML("Demo Suspens"))), it(reg("needs_review", ML("demo  suspens"))), it(reg("needs_review", ML("Demo Rent Co"))),
  it(reg("needs_review", "Tally's reply: created 0 of 1, exceptions 1")), it(reg("refused", "Tally's reply: created 0 of 1: GSTIN of the party is not valid"))];
const gs = F.fixGroups(items);
ok(gs[0].kind === "ledger" && gs[0].items.length === 2 && gs[0].name === "Demo Suspens", "the two entries naming Demo Suspens (any spacing, case) together, first");
ok(gs.filter((g) => g.kind === "ledger").length === 2 && gs.some((g) => g.kind === "bridge") && gs.some((g) => g.kind === "entry" && g.sub === "gst_details"), "Demo Rent Co, the voucher number and the GSTIN apart");

console.log("3. Post now only when safe");
const held = items[0], asked = (state, at) => ({ state, asked_at: at || "2026-12-18T05:30:00Z" });
ok(F.postStep(held, null, true) === "check", "held in Import Exceptions, not checked: Check Tally first");
ok(F.postStep(held, asked("notseen", "2026-12-17T05:00:00Z"), true) === "check", "a check asked BEFORE it was held does not count");
ok(F.postStep(held, asked("waiting"), true) === "checking", "asked: checking");
ok(F.postStep(held, asked("notseen"), false) === "fix", "not found, ledger still missing in Tally: fix first (sending as it was would be held again)");
ok(F.postStep(held, asked("notseen"), true) === "confirm", "not found, ledger now in Tally: sent again once (with the person's word)");
ok(F.postStep(held, asked("found"), true) === "" && F.postStep(held, asked("confirmed"), true) === "", "found / already confirmed: nothing to press");
ok(F.postStep(held, asked("given_up"), true) === "check", "a check given up: ask again");
const ref = it(reg("refused", ML("Demo Rent Co")));
ok(F.postStep(ref, null, false) === "fix" && F.postStep(ref, null, true) === "post", "refused (nothing in Tally): post once the ledger is fixed");
ok(F.postStep(it(reg("refused", "Could not set 'SVCurrentCompany'")), null) === "post", "refused, company not open: post now");
ok(F.postStep(it(reg("sent", "No word from the FinCom Bridge on this posting for 2 hours")), null) === "", "still with the bridge: nothing here");
ok(F.postStep(it(reg("needs_review", "already sent from this computer")), null) === "check", "the resend guard: Check Tally first");
ok(F.postStep(items[4], null) === "", "a reason the panel cannot fix: nothing");

ok(F.postStep(it(reg("refused", "already sent from this computer")), null) === "check", "refused by the resend guard: Check Tally, never straight Post now");
ok(F.postStep(it(reg("refused", "already sent from this computer")), asked("notseen", "2026-12-18T05:30:00Z"), true) === "confirm", "  ... and once not found: sent again once (confirm)");
ok(F.postStep(it(reg("refused", "Tally's reply: created 2 of 3, exceptions 1")), null) === "check", "refused, a batch made in part: Check Tally");
ok(F.postStep(it(reg("refused", "Not linked: choose the Tally company this client posts to")), null) === "", "the company not linked: no Post now until it is");

console.log("4. which bank lines the panel may re-ledger");
const live = (j) => j === "jlive";
ok(F.lineEdit({ state: "ready", ledger: "X" }, live) === "", "a ready line: yes");
ok(F.lineEdit({ state: "sent" }, live) === "sending" && F.lineEdit({ state: "intally" }, live) === "sending" && F.lineEdit({ state: "posted" }, live) === "sending", "sent, in Tally, posted: never");
ok(F.lineEdit({ state: "ready", postJob: "jlive" }, live) === "sending" && F.lineEdit({ state: "ready", postJob: "jdone" }, live) === "", "a line whose posting is still with the bridge: never; a finished one: yes");
ok(F.lineEdit({ state: "ready", checking: true }, live) === "sending", "being checked: never");
ok(["tdsAtPay", "billId", "billRef", "tdsLedger", "sal"].every((k) => F.lineEdit({ state: "ready", [k]: k === "tdsAtPay" ? 100 : "x" }, live) === "linked") && F.lineEdit({ state: "ready", splits: [{}] }, live) === "linked" && F.lineEdit({ state: "ready", salesIds: ["v1"] }, live) === "linked", "TDS, bill, invoice, split: opened, not changed here");
ok(F.lineEdit({ state: "ready", splits: [], salesIds: [], tdsAtPay: 0 }, live) === "", "empty links: yes");

console.log("5. the steps in Tally");
ok(/create ledger “Demo Suspens”/.test(F.tallySteps(gs[0], "")) && /Creating the ledger in Tally lets Tally book its waiting entries itself .*; then press I've done it — check Tally/.test(F.tallySteps(gs[0], "")), "missing ledger: create it in Tally, Tally books the waiting entries, then check");
ok([F.tallySteps(gs[0], ""), F.tallySteps(gs[0], "Suspense A/c"), F.tallySteps({ kind: "bridge" })].every((t) => /In Tally press Alt\+O \(Import\) › Exceptions/.test(t) && !/Display More Reports|Gateway of Tally/.test(t)), "Tally's path: Alt+O (Import) › Exceptions, everywhere");
ok(/change ledger “Demo Suspens” to “Suspense A\/c”/.test(F.tallySteps(gs[0], "Suspense A/c")), "another ledger chosen: change it there, accept");
ok(!/\\|[A-Z]:\\|PC-/.test(F.tallySteps(gs[0], "")), "no computer names");
console.log("6. the run after a press: its rows, its failures, when the pop-up opens");
{
  const AT = Date.parse("2026-12-20T05:00:00Z"), run = { at: AT, jobs: new Set(["jr"]), end: AT + 60000, shown: false };
  const g = (state, more) => Object.assign({ fincom_id: "f" + Math.random(), state, job_id: "old", queued_at: "2026-12-19T05:00:00Z" }, more || {});
  const regs = [g("in_tally", { job_id: "jr" }), g("refused", { job_id: "jr" }), g("needs_review", { queued_at: "2026-12-20T05:00:30Z" }), g("refused"), g("queued", { queued_at: "2026-12-20T04:59:00Z" })];
  const rows = F.runRows(regs, run);
  ok(rows.length === 4 && !rows.includes(regs[3]), "the run's rows: its postings, or queued since the press (2 minutes of the cloud's clock); an older refusal is not");
  ok(!F.runSettled(rows) && F.runSettled(rows.filter((x) => x.state !== "queued")), "settled only when none is queued or with the bridge");
  const items = regs.map((r) => ({ p: { reg: r } }));
  ok(F.runFailed(items, run).length === 4 && F.runFailed(items, run).every((it) => rows.includes(it.p.reg)), "the failures shown: only the run's");
  ok(!F.popDue(run, 0, true, AT + 61000), "no failures: no pop-up");
  ok(F.popDue(run, 2, true, AT + 61000), "answers in, 2 failed: open");
  ok(!F.popDue(run, 2, false, AT + 120000) && F.popDue(run, 2, false, AT + 60000 + 300000), "answers still coming: open 5 minutes after the end with those so far");
  ok(!F.popDue(Object.assign({}, run, { shown: true }), 2, true, AT + 61000) && !F.popDue(Object.assign({}, run, { end: 0 }), 2, true, AT), "once a run; never while it runs");
}

console.log("7. a ledger chosen for many");
{
  const live = () => false, I = (sub, kind, name) => ({ kind, p: { sub, name } });
  ok(F.bulkLedger(I("missing_ledger", "bank", "Demo Rent"), { state: "ready", ledger: "demo  rent" }, live) === "change", "a bank line naming the missing ledger: changed");
  ok(F.bulkLedger(I("missing_ledger", "bank", "Demo Rent"), { state: "ready", ledger: "Office Rent", tdsLedger: "Demo Rent" }, live) === "open", "the missing ledger is not the line's own (its TDS): opened");
  ok(F.bulkLedger(I("missing_ledger", "bank", "Demo Rent"), { state: "ready", ledger: "Demo Rent", tdsAtPay: 100 }, live) === "open", "a line with TDS at payment: opened");
  ok(F.bulkLedger(I("missing_ledger", "bank", "Demo Rent"), { state: "sent", ledger: "Demo Rent" }, live) === "open", "a sent line: never changed");
  ok(F.bulkLedger(I("ambiguous_ledger", "bank", ""), { state: "ready", ledger: "Sundry Receipts" }, live) === "change", "two ledgers alike: the line takes the one chosen");
  ok(F.bulkLedger(I("missing_ledger", "sale", "Demo Rent"), null, live) === "open" && F.bulkLedger(I("missing_ledger", "bill", "X"), null, live) === "open", "a sale, a bill: opened (its own edit keeps its links)");
  ok(F.bulkLedger(I("gst_details", "bank", ""), { state: "ready" }, live) === "", "not a ledger problem: nothing");
  ok(F.postStep({ kind: "bank", p: { sub: "ambiguous_ledger", reg: { state: "refused", job_id: "j" } } }, null, false) === "fix" && F.postStep({ kind: "bank", p: { sub: "ambiguous_ledger", reg: { state: "refused", job_id: "j" } } }, null, true) === "post", "two ledgers alike, refused: posted once a ledger is chosen");
}
console.log("8. the run's register read: every 30 s, every 60 s after 10 minutes");
ok(F.readEvery(0) === 30000 && F.readEvery(599000) === 30000 && F.readEvery(601000) === 60000, "30 s, then 60 s");
console.log(fails ? fails + " FAILED" : "all ok");
process.exit(fails ? 1 : 0);
