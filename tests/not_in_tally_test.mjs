// node tests/not_in_tally_test.mjs - next-fix-popup, "No entry should remain silent": every state an entry of the posting
// register can be in, and every reason (sub_code), is either in Tally / settled, or shows with a reason in BOTH the firm-wide
// notice (app/src/lib/notInTally.js: the bell, Home) and on its page (app/src/lib/notThrough.js problem(): Didn't go through,
// or waitLine: the grey line under Ready to post). Made-up records only.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
globalThis.S = { companies: { c1: { name: "Demo Client" } } };
const NI = await import(path.join(SRC, "app/src/lib/notInTally.js"));
const NT = await import(path.join(SRC, "app/src/lib/notThrough.js"));
const PR = await import(path.join(SRC, "server/_shared/postreasons.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-20T06:00:00Z"), iso = (t) => new Date(t).toISOString(), H = 3600000;
const reg = (state, sub, words, ago, more) => Object.assign({ client_id: "c1", fincom_id: "f-" + Math.random().toString(36).slice(2), entry_id: "", kind: "bank", state, sub_code: sub, tally_words: words || "",
  queued_at: iso(NOW - ago), sent_at: iso(NOW - ago + 60000), changed_at: iso(NOW - ago + 60000), closed_at: null, company: "Demo Co" }, more || {});
const inNotice = (g) => NI.groupsOf([g], NOW).some((x) => x.n === 1 && x.reasons.length === 1 && x.reasons[0][0] && NI.reasonWords(x.reasons).length > 3);
const onPage = (g) => { const p = NT.problem(g, "c1", NOW); return !!p && (NT.isGone(p) ? !!(p.words && p.words.length > 5) : !!NT.waitLine(g, "c1", { postTo: "Demo Co" }, NOW, [], [])); };

console.log("1. every reason, refused or held: in the notice and on its page with words");
for (const sub of PR.SUB_CODES()) for (const st of ["refused", "needs_review"]) {
  const g = reg(st, sub, "", 3 * H);
  ok(inNotice(g), st + " " + sub + ": in the firm-wide notice (" + NI.reasonWords(NI.groupsOf([g], NOW)[0] ? NI.groupsOf([g], NOW)[0].reasons : []) + ")");
}
for (const w of ["Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo X' does not exist!", "Voucher No. is missing", "already sent from this computer", "Tally ignored it (it may already exist).", "Not sent: Tally has more than one ledger matching 'A'. Choose one.", "something new Tally said"]) {
  const g = reg("refused", null, w, 3 * H);
  ok(inNotice(g) && onPage(g), "refused with Tally's words '" + w.slice(0, 40) + "': notice and page");
  const h = reg("needs_review", null, w, 3 * H);
  ok(inNotice(h) && onPage(h), "held with those words: notice and page");
}

console.log("2. waiting: queued or with the bridge");
const words = { queued: ["", "Not posted yet: Tally is closed on the computer that has this client", "FinCom Bridge could not be reached for over 6 hours", "Still waiting after 3 hours"], sent: ["", "No word from the FinCom Bridge on this posting for 2 hours", "Taken by the FinCom Bridge that has the company open"] };
for (const st of ["queued", "sent"]) for (const w of words[st]) {
  const old = reg(st, null, w, 3 * H, { job_id: "j1" }), young = reg(st, null, w, 20 * 60000, { job_id: "j1" });
  ok(inNotice(old), st + " for 3 hours ('" + (w || "no words").slice(0, 40) + "'): in the notice");
  ok(onPage(old), st + " for 3 hours: on its page with a reason (Didn't go through or the waiting line)");
  ok(!NI.notInTally([young], NOW).length, st + " for 20 minutes: not in the notice yet");
  ok(onPage(young), st + " for 20 minutes (" + (w || "no words").slice(0, 30) + "): its page still says why it waits");
}

console.log("3. settled: in no notice");
for (const st of ["in_tally", "released", "posted", "confirmed"]) ok(!NI.notInTally([reg(st, null, "", 3 * H)], NOW).length, st + ": not in the notice");
ok(!NI.notInTally([reg("refused", "missing_ledger", "", 3 * H, { closed_at: iso(NOW - H) })], NOW).length, "closed by an owner (duplicate, deleted from the list): not in the notice (its page lists it under Closed)");

console.log("4. grouped by client and reason, with the page");
const gs = NI.groupsOf([reg("refused", "missing_ledger", "", H * 2), reg("needs_review", "missing_ledger", "", H * 2), reg("refused", "gst_details", "", 2 * H, { kind: "sales" }),
  reg("refused", "bridge_off", "", 2 * H, { client_id: "c2", kind: "bill" }), reg("refused", "", "", 2 * H, { client_id: "c2", kind: "voucher", entry_id: "dc-tp-202611-x-p1" })], NOW);
ok(gs.length === 2 && gs[0].cid === "c1" && gs[0].n === 3 && gs[0].reasons[0][0] === "missing_ledger" && gs[0].reasons[0][1] === 2 && gs[0].page === "bank", "one client: 3, Ledger missing 2 first, its page Bank");
ok(gs[1].pages.some(([p]) => p === "payroll") && gs[1].pages.some(([p]) => p === "bills"), "the other: a bill (Purchase) and a payroll voucher (Payroll)");
ok(/Ledger missing in Tally 2/.test(NI.reasonWords(gs[0].reasons)), "the reasons in plain words (" + NI.reasonWords(gs[0].reasons) + ")");
ok(!/PC-|\\\\/.test(NI.reasonWords(gs[0].reasons)), "no computer names");
console.log("5. the bell's forced read: at most once in 30 s");
{
  let n = 0; globalThis.TCloud = { on: () => true, restAll: async () => { n++; return []; } };
  NI.load(true); await new Promise((r) => setTimeout(r, 10)); NI.load(true); await new Promise((r) => setTimeout(r, 10)); NI.load(true); await new Promise((r) => setTimeout(r, 10));
  ok(n === 1, "three bell openings in a row: one read (" + n + ")");
}
console.log("6. the waiting line never names the computer (no Windows name, no FinCom label)");
{
  globalThis.PcName = { label: (id) => (id === "dev-a" ? "Computer K7R" : "a computer") };
  const job = { id: "jw", status: "waiting", taken_by: "go-a", device_id: "dev-a", created_at: iso(NOW - 3 * H), updated_at: iso(NOW - 3 * H), first_taken_at: iso(NOW - 3 * H), items: [], entry_ids: ["x"] };
  const dev = { id: "dev-a", name: "PC-SECRETNAME · SECRET\\asha", last_seen: iso(NOW - 3 * H), info: { computer: "PC-SECRETNAME", beat: { at: iso(NOW - 3 * H), every: 30, tally: false }, bridges: { "go-a": { computer: "PC-SECRETNAME", user: "SECRET\\asha", at: iso(NOW - 3 * H), every: 30 } } } };
  const g = reg("queued", null, "", 3 * H, { job_id: "jw" });
  const t = NT.waitLine(g, "c1", { postTo: "Demo Co" }, NOW, [job], [dev]);
  ok(/the Tally computer/.test(t) && !/SECRET|asha|PC-|K7R/.test(t), "the line: " + t);
}
console.log(fails ? fails + " FAILED" : "all ok");
process.exit(fails ? 1 : 0);
