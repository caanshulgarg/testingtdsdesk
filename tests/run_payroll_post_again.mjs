// node tests/run_payroll_post_again.mjs - next-payroll-post-again: "Deleted in Tally – post again" on the Payroll page, as
// the Bank page's two steps (src/js/96 bankHeldFreeOk, src/js/98 PostReg.release / confirmHeld). A month whose parts Tally
// set aside in its Import Exceptions stops Approve (parkedStop) and FinCom never sends it again by itself. A member who may
// post says the copies were deleted there; FinCom reads Tally's day again AFTER that word (the fresh check); only when that
// read has none of the copies, and the member confirms after it, ONE fresh copy goes under a new part id. Made-up data only
// (the month's shape is the staging case of 17-Dec-2026: three set-aside copies p1-p3, p1 also naming a cost centre).
//   1. the word alone sends nothing; a read not after the word, or a word before the held reply, never counts
//   2. the read finds a copy in Tally's books: not sent, said plainly
//   3. the read has none: exactly one send, a new part id; the release honoured once (a copy set aside again stops)
//   4. a master Tally named missing for a copy and still missing: not sent, said plainly; once there, it goes
import * as TPost from "../app/src/lib/payrollPost.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const row = (name, earn, tds, pt, pf, esi) => { const gross = Object.values(earn).reduce((s, x) => s + x, 0); return { name, month: "202610", date: "2026-10-31", earn, ded: {}, gross: Math.round(gross * 100) / 100, tds, profTax: pt, pf, esi, net: Math.round((gross - tds - pt - pf - esi) * 100) / 100 }; };
const ROWS = [row("Rohan Madeup", { Basic: 25000, HRA: 10000, "Special Allowance": 15000 }, 2500, 200, 1800, 0), row("Asha Verma", { Basic: 15000, HRA: 6000, "Special Allowance": 4000 }, 0, 200, 1800, 188),
  row("Mehta, Sunil", { Basic: 6774.19, HRA: 2709.68, "Special Allowance": 1354.84 }, 0, 0, 813, 82)];
const HEADS = { "Basic Pay": { type: "Earnings for Employees" }, "HRA": { type: "Earnings for Employees" }, "Special Allowance": { type: "Earnings for Employees" }, "Income Tax": { type: "Deductions from Employees", stat: "Income Tax" },
  "Professional Tax": { type: "Deductions from Employees", stat: "Professional Tax" }, "PF Employee 12%": { type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)" },
  "ESI Employee": { type: "Employees' Statutory Deductions", stat: "Employee State Insurance" }, "PF Employer": { type: "Employer's Statutory Contributions" } };
const EMPS = ROWS.map((r) => ({ name: r.name }));
const E = (o) => Object.assign({ id: "n1", client_id: "c1", source: "payroll", dedupe: "payroll:202610", state: "ready",
  voucher: { type: "Journal", kind: "payroll", period: "202610", date: "20261031", party: "Salary Payable", lines: [{ ledger: "Salary", dr: 85838.71 }, { ledger: "TDS on Salary 192", cr: 2500 }, { ledger: "Professional Tax Payable", cr: 400 }, { ledger: "PF Payable", cr: 4413 }, { ledger: "ESI Payable", cr: 270 }, { ledger: "Salary Payable", cr: 78255.71 }] } }, o || {});
const id = (k) => "dc-tp-202610-c1-p" + k, DAY = "2026-10-31", SAID = "Tally's reply: created 0 of 1, exceptions 1";
const iso = (t) => new Date(t).toISOString();

// the month as staging had it: p1 and p2 retired (their postings withdrawn), p3 answered with an exception, its id held
function world(o = {}) {
  const log = [], drafts = {}, posts = [], rpcs = [];
  const A = {
    postGate: () => ({ ok: true }), postCompany: () => "ZZ Made Up Traders", me: () => o.me || "Made-up Owner", plainWhy: (m) => String(m || "").replace(/^Failed:\s*/, ""),
    tallyIdOf: (x) => String(x.vchId || ""), clientLedgers: async () => (o.ledgers || ["Salary Payable", "Salary"]).map((name) => ({ name })),
    Drafts: { get: (cid, i) => drafts[i] || null, load: async () => Object.values(drafts), save: async (cid, d, what) => { if (o.saveFail && o.saveFail(d, what)) { log.push("save failed " + d.id); return false; } drafts[d.id] = JSON.parse(JSON.stringify(d)); log.push("save " + d.id + ": " + what); return true; } },
  };
  const exc = (k, extra) => Object.assign({ id: id(k), ok: false, accepted: true, needsReview: true, outcomeUnknown: true, created: 0, altered: 0, errors: 0, exceptions: 1, batchN: 1, message: SAID }, extra || {});
  // each copy in its own posting, as staging has them: Tally's answer stamped accepted_at on its id row (a set-aside copy is
  // "accepted" by Tally's import too), before FinCom held the copy; no match, no voucher in Tally's reply
  const job = (k, at, r) => ({ id: "j-pa-000" + k, status: "done", company: "ZZ Made Up Traders", created_at: at, updated_at: iso(Date.parse(at) + 9000), results: [r] });
  const jobs = o.jobs || [job(1, "2026-12-15T11:28:42Z", exc(1, o.p1 || { message: SAID + ": Cost Centre 'Asha Verma' does not exist!", lineError: ["Cost Centre 'Asha Verma' does not exist!"] })),
    job(2, "2026-12-16T06:09:30Z", exc(2)), job(3, "2026-12-16T11:59:39Z", exc(3))];
  const idRows = jobs.map((j) => ({ job_id: j.id, fincom_id: j.results[0].id, created_at: j.created_at, accepted_at: iso(Date.parse(j.created_at) + 8000), matched_at: null, reply_vch: null }));
  const q = (p, k) => decodeURIComponent((String(p).match(new RegExp(k + "=(?:eq\\.|in\\.\\()([^&)]+)")) || [])[1] || "");
  const answer = o.answer || ((v) => ({ id: v.id, ok: true, created: 1, vchId: "9" + posts.length, vchNumber: "PR-" + posts.length, word: "In Tally" }));
  const g = { tallyVia: () => "cloud", Bridge: { st: { version: "2.5.32" }, post: async (pl) => { posts.push(pl); log.push("post " + pl.vouchers.map((v) => v.id).join(",")); return { ok: true, results: [answer(pl.vouchers[0], posts.length)] }; } },
    TCloud: { on: () => true, has: () => true, postThrough: () => ({ version: o.version || "2.5.32", computer: "MADEUP-PC" }), rpc: async (fn, a) => { rpcs.push(fn + " " + (a.p_id || (a.p_days || []).join(","))); return (fn === "tally_post_withdraw" && o.withdraw && o.withdraw(a)) || { ok: true }; } },
    Cloud: { api: async (p) => {
      if (/^night_entries/.test(String(p))) return [JSON.parse(JSON.stringify(E()))];
      if (/^tally_post_ids/.test(String(p))) { const f = q(p, "fincom_id"); return idRows.filter((r) => !f || r.fincom_id === f); }
      if (/^tally_post_jobs/.test(String(p))) { if (o.jobsDown && o.jobsDown()) throw new Error("network down"); const f = q(p, "id").split(","); return jobs.filter((j) => f.includes(j.id)); }
      return jobs; } } };
  const rpc = async (fn, a) => { log.push(fn); if (o.onRpc) await o.onRpc(fn, a, drafts); return { ok: true }; };
  const month = { dayAt: { [DAY]: o.readAt || iso(Date.now() - 60000) }, parts: {} };
  const env = { g, A, rpc, co: { id: "c1", payrollMethod: { value: "tally" }, payHeadPlan: { "earn:Basic": "Basic Pay" } }, recheck: async () => "", books: { salary: ROWS },
    pay: { employees: o.emps || EMPS, heads: HEADS, allocs: o.allocs || [] }, readMonth: async () => JSON.parse(JSON.stringify(month)) };
  const leg = {
    [id(1)]: { id: id(1), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 2, vouchers: [{ id: id(1), date: DAY }], state: "failed", replacedBy: [id(2)], job: "j-pa-0001",
      retiredBy: { at: "2026-12-16T06:09:29.000Z", by: "Made-up Staff", why: "not in Tally’s copy of 2026-10-31 read after the send", withdrawn: "j-pa-0001" },
      sent: { at: "2026-12-15T11:28:42.000Z", answered: "gone", dayGone: DAY, goneAt: "2026-12-16T06:09:28.000Z" }, results: { [id(1)]: { ok: false, state: "failed", msg: "FinCom checked Tally’s 31-Oct: the earlier send is not there.", said: "not in Tally", at: "2026-12-16T06:09:28.000Z" } } },
    [id(2)]: { id: id(2), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id(2), date: DAY }], state: "failed", replacedBy: [id(3)], job: "j-pa-0002",
      retiredBy: { at: "2026-12-16T11:59:38.000Z", by: "Made-up Staff", why: "not in Tally’s copy of 2026-10-31 read after the send", withdrawn: "j-pa-0002" },
      sent: { at: "2026-12-16T06:09:30.000Z", answered: "gone", dayGone: DAY, goneAt: "2026-12-16T09:32:29.000Z" }, results: { [id(2)]: { ok: false, state: "failed", msg: "FinCom checked Tally’s 31-Oct: the earlier send is not there.", said: "not in Tally", at: "2026-12-16T09:32:29.000Z" } } },
    [id(3)]: { id: id(3), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id(3), date: DAY }], state: "failed", job: "j-pa-0003",
      sent: { at: "2026-12-16T11:59:39.000Z", answered: "refused" }, results: { [id(3)]: { ok: false, state: "failed", msg: "Tally refused it: it created nothing (exceptions 1) and gave no reason.", said: SAID, idHeld: true, at: "2026-12-16T11:59:51.000Z" } } },
  };
  Object.values(leg).forEach((d) => { drafts[d.id] = JSON.parse(JSON.stringify(d)); });
  const co = env.co, ask = [];
  const askDay = async (c, ds) => { ask.push(c + ":" + ds.join(",")); return { asked: ds }; };
  const step = (now) => TPost.againLoad(co, "202610", A, g, { readMonth: env.readMonth, now, askDay });
  const say = (why, now) => TPost.againAsk(co, "202610", A, why, g, { now, askDay: async (c, ds) => { ask.push("force " + c + ":" + ds.join(",")); return { asked: ds }; } });
  const confirm = (why, now) => TPost.againConfirm(co, "202610", A, why, g, { readMonth: env.readMonth, now });
  return { log, drafts, posts, rpcs, env, A, g, month, ask, step, say, confirm, jobs, idRows };
}
const sent = (w) => w.posts.map((p) => p.vouchers[0].id).join(",");

console.log("1. the word alone sends nothing; a read before the word, or a word before the held reply, never counts");
{
  const w = world();
  let r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.parkedStop && !w.posts.length && /does not send it a third time/.test(r.why), "the month's third copy set aside: Approve stops, nothing sent: " + r.why);
  let s = await w.step();
  ok(s.step === "ask" && s.ids.join() === [id(1), id(2), id(3)].join() && /Deleted in Tally – post again/.test(s.words) && /do not accept/.test(s.words), "the step offers ‘Deleted in Tally – post again’ for the three copies: " + s.words);
  const bad = await w.say("  ", Date.now() + 1000);
  ok(!bad.ok && /Say what you did in Tally/.test(bad.why), "no reason: not kept, said: " + bad.why);
  const tWord = Date.now() + 1000, a = await w.say("Deleted the three FinCom copies from Import Exceptions", tWord);
  const pa = w.drafts[id(3)].postAgain || {};
  ok(a.ok && pa.at === iso(tWord) && pa.by === "Made-up Owner" && (pa.copies || []).join() === [id(1), id(2), id(3)].join() && w.ask.join() === "force c1:" + DAY && w.log.some((l) => /Deleted in Tally – post again/.test(l)),
    "the word kept on the newest copy's draft (who, when, why, the copies), the day asked of the Tally computer at once (forced): " + JSON.stringify(pa));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop, "the word alone, no read since: Approve sends nothing: " + r.why);
  s = await w.step();
  ok(s.step === "checking" && /waits for that read/.test(s.words) && /nothing is sent/.test(s.words), "the step says FinCom waits for Tally's day read after the word: " + s.words);
  // a read that came in between the held reply and the word: not after the word, never the check
  w.month.dayAt[DAY] = iso(tWord - 500);
  s = await w.step();
  const c0 = await w.confirm("Deleted them", tWord + 2000);
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(s.step === "checking" && !c0.ok && !w.posts.length && !(w.drafts[id(3)].postAgain || {}).confirmedAt, "a read before the word: still checking, the confirm refused, nothing sent: " + c0.why);
  // never silent: 10 minutes on with no read, it says what to check
  s = await w.step(tWord + TPost.STALL_MS + 1000);
  ok(s.step === "checking" && /over 10 minutes/.test(s.words) && /FinCom Bridge is running/.test(s.words), "10 minutes after the word with no read: said plainly what to check: " + s.words);
}
{
  // a word (and a read, and a confirm) all from BEFORE the held reply: never counts
  const w = world();
  await TPost.approveTallyPayroll(E(), w.env);          // p3 settled (its held reply's settling time: now)
  const held = TPost.heldAtOf(w.drafts[id(3)]);
  w.drafts[id(3)].postAgain = { at: iso(held - 60000), by: "Made-up Owner", why: "old", copies: [id(1), id(2), id(3)], days: [DAY], readAt: iso(held - 30000), confirmedAt: iso(held - 20000), confirmedBy: "Made-up Owner" };
  w.month.dayAt[DAY] = iso(Date.now() + 5000);
  const r = await TPost.approveTallyPayroll(E(), w.env), s = await w.step();
  ok(!r.ok && !w.posts.length && r.parkedStop && s.step === "ask" && /before Tally’s last answer/.test(s.words), "a word given before the held reply: not counted, nothing sent, the step asks again: " + s.words);
  // a word that does not cover a copy made since: not counted either
  w.drafts[id(3)].postAgain = { at: iso(Date.now() + 1000), by: "Made-up Owner", why: "x", copies: [id(1), id(3)], days: [DAY] };
  ok((await w.step()).step === "ask", "a word that does not cover every copy (p2 left out): not counted");
}

{
  // the word given after Tally's answer but before FinCom settled that send (the step is offered as soon as the answer says
  // set aside): it counts, by the answer's time (kept as sent.answeredAt when FinCom settles it), never the settling's
  const w = world();
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000);
  const c = await w.confirm("Deleted them", tWord + 5000);
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(c.ok && r.ok && sent(w) === id(4) && w.drafts[id(3)].sent.answeredAt === "2026-12-16T11:59:51.000Z", "a word after Tally's answer, before FinCom settled it: counts; one fresh copy: " + sent(w) + " " + JSON.stringify(w.drafts[id(3)].sent));
}

console.log("2. the fresh check finds a copy in Tally's books: not sent, said plainly");
{
  const w = world();
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord);
  w.month.dayAt[DAY] = iso(tWord + 4000);
  w.month.parts[id(2)] = { found: true, no: "77", narr: "Salary TDSDesk:" + id(2), employees: [] };
  const s = await w.step(), c = await w.confirm("Deleted them", tWord + 5000);
  ok(s.step === "seen" && /Tally has part 1 \(dc-tp-202610-c1-p2, voucher no\. 77\)/.test(s.words) && /accepted in Tally, not deleted/.test(s.words) && /Nothing was sent/.test(s.words), "the read finds p2 in Tally's books: said plainly: " + s.words);
  ok(!c.ok && /Nothing was sent/.test(c.why) && !(w.drafts[id(3)].postAgain || {}).confirmedAt, "the confirm is refused with the same words");
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && /Tally has it now/.test(r.why), "Approve sends nothing either (the retired part in Tally after all): " + r.why);
}

console.log("3. the fresh check has none: exactly one send under a new id; honoured once");
{
  const w = world();
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted FinCom’s three copies from Import Exceptions", tWord);
  // confirmed BEFORE the read came in: refused (the check first)
  const early = await w.confirm("Deleted them", tWord + 1000);
  ok(!early.ok && !(w.drafts[id(3)].postAgain || {}).confirmedAt, "the second step before the read: refused: " + early.why);
  w.month.dayAt[DAY] = iso(tWord + 4000);
  let s = await w.step();
  ok(s.step === "notseen" && /does not have any of the 3 copies/.test(s.words) && /I deleted it from Tally’s Import Exceptions and Tally does not have it – post again/.test(s.words), "read after the word, none of the copies there: the second step offered: " + s.words);
  const c = await w.confirm("Deleted p1-p3 in Import Exceptions", tWord + 5000), pa = w.drafts[id(3)].postAgain || {};
  ok(c.ok && pa.confirmedAt === iso(tWord + 5000) && pa.readAt === iso(tWord + 4000) && pa.confirmedBy === "Made-up Owner", "confirmed after the read: who, when and the read it rests on kept");
  s = await w.step();
  ok(s.step === "released" && /one fresh copy, once/.test(s.words), "released: " + s.words);
  const r = await TPost.approveTallyPayroll(E(), w.env), d4 = w.drafts[id(4)] || {}, p3 = w.drafts[id(3)];
  ok(r.ok && sent(w) === id(4), "exactly one send, under a new part id (p4): " + sent(w) + " " + (r.words || r.why));
  ok(p3.postAgain.usedAt && (p3.postAgain.usedFor || []).join() === id(4) && p3.retiredBy && (p3.replacedBy || []).join() === id(4) && w.rpcs.includes("tally_post_withdraw " + id(3)),
    "the release marked used (for p4) before the send; p3 retired, its posting withdrawn");
  const rb = d4.releasedBy || {};
  ok(rb.by === "Made-up Owner" && rb.at === iso(tWord + 5000) && (rb.word || {}).at === iso(tWord) && (rb.replaces || []).join() === [id(1), id(2), id(3)].join() && rb.readAt === iso(tWord + 4000),
    "the new draft says who released it, when, on which read, and which copies it replaces: " + JSON.stringify(rb));
  ok(/Sent once after Made-up Owner said the set-aside copies/.test(r.words || "") && /Asha Verma/.test(r.words || "") && /salary details/.test(r.words || ""), "the words say why it went, and what FinCom cannot see (the cost centre Tally named before is an employee now; salary details): " + r.words);
  const r2 = await TPost.approveTallyPayroll(E(), w.env);
  ok(w.posts.length === 1, "pressed again: nothing more sent (" + w.posts.length + "): " + (r2.words || r2.why));
}
{
  // the one fresh copy set aside again: never a second copy for the same word
  const w = world({ answer: (v) => ({ id: v.id, ok: false, needsReview: true, accepted: true, parked: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, message: SAID, bridgeVer: "2.5.32", sentAt: new Date().toISOString() }) });
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000); await w.confirm("Deleted them", tWord + 5000);
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && sent(w) === id(4) && r.parkedStop && /the one fresh copy FinCom sent after Made-up Owner said/.test(r.why) && /once more/.test(r.why), "set aside again: one copy only (p4), said plainly: " + r.why);
  for (let i = 0; i < 3; i++) await TPost.approveTallyPayroll(E(), w.env);
  const s = await w.step();
  ok(sent(w) === id(4) && s.step === "ask" && s.ids.includes(id(4)) && /The last “post again” was used/.test(s.words), "three more presses: still the one copy; the step asks for a new word (the release used): " + s.words);
}

console.log("4. a master Tally named missing, still missing: not sent, said plainly");
{
  // p1's copy named a ledger Tally lacked; FinCom's read of Tally still lacks it
  const w = world({ p1: { message: SAID + ": Ledger 'Made Up Pay Ledger' does not exist!", lineError: ["Ledger 'Made Up Pay Ledger' does not exist!"] } });
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000); await w.confirm("Deleted them", tWord + 5000);
  let r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.againMissing && /Ledger ‘Made Up Pay Ledger’ does not exist/.test(r.why) && /still does not have it/.test(r.why) && /Nothing was sent/.test(r.why) && !(w.drafts[id(3)].postAgain || {}).usedAt,
    "the ledger still missing: not sent, said plainly, the release kept for later: " + r.why);
  // created in Tally since (FinCom's read has it): the one copy goes
  w.A.clientLedgers = async () => ["Salary Payable", "Salary", "Made Up Pay Ledger"].map((name) => ({ name }));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && sent(w) === id(4), "the ledger in Tally now: the one fresh copy goes: " + sent(w) + " " + (r.words || r.why));
}
{
  // p1's copy named a cost centre: the employee still not in Tally's payroll: not sent
  const w = world();
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000); await w.confirm("Deleted them", tWord + 5000);
  w.env.pay.employees = [{ name: "Rohan Madeup" }, { name: "Mehta, Sunil" }];
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && /Asha Verma/.test(r.why) && /Create/.test(r.why), "the cost centre (employee) still missing in Tally: not sent, said: " + r.why);
  const am = TPost.againMastersWhy([{ kind: "centre", name: "Asha Verma", part: 1 }], { pay: { employees: [{ name: "Rohan Madeup" }] }, vouchers: [{ employees: [{ name: "Asha Verma", heads: [] }] }] });
  ok(/Cost Centre ‘Asha Verma’ does not exist/.test(am.why) && /still do not have “Asha Verma”/.test(am.why) && /Gateway of Tally/.test(am.why), "againMastersWhy: a cost centre still missing, said with the way to create it: " + am.why);
  ok(TPost.againMastersWhy([{ kind: "centre", name: "Asha Verma", part: 1 }], { pay: { employees: [{ name: "Rohan Madeup" }] }, vouchers: [{ employees: [{ name: "Rohan Madeup", heads: [] }] }] }).why === "", "a cost centre not in the voucher sent now: no stop");
  const mm = TPost.missingMastersOf("Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Akash Kumar' does not exist! | Could not find Ledger 'Zed'").map((x) => x.kind + ":" + x.name).join();
  ok(mm === "centre:Akash Kumar,ledger:Zed", "missingMastersOf reads the kind and name of each master Tally named: " + mm);
}
{
  // an older bridge than 2.5.31: the release waits (the voucher number is what Tally lacked), said plainly
  const w = world({ version: "2.5.30" });
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000); await w.confirm("Deleted them", tWord + 5000);
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && /older than 2\.5\.31/.test(r.why) && /Your word that the copies were deleted stays/.test(r.why) && !(w.drafts[id(3)].postAgain || {}).usedAt, "the bridge older than 2.5.31: not sent, the release kept: " + r.why);
}

// review of cd839fdce: the release's own guards right before the one fresh send
const released = async (o) => {
  const w = world(o);
  if (o && o.before) o.before(w);
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000); await w.confirm("Deleted them", tWord + 5000);
  return { w, readAt: tWord + 4000 };
};
const usedOf = (w) => (w.drafts[id(3)].postAgain || {}).usedAt;
console.log("5. a copy the cloud sent again after the read (settle, recheck or a Retry): nothing sent, said plainly");
{
  // the cloud queued old p3 again after the read (a hand-back or a Retry): live in the queue
  const { w } = await released();
  w.jobs[2].status = "waiting";
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && !usedOf(w) && /Nothing was sent/.test(r.why || ""), "p3's posting waiting again in FinCom's cloud: p4 not sent, the release not used: " + r.why);
}
{
  // ... and already finished: Tally booked it (created 1) and the posting moved after the read; the day read not repeated
  const { w, readAt } = await released();
  Object.assign(w.jobs[2], { status: "done", updated_at: iso(readAt + 2000), results: [{ id: id(3), ok: true, created: 1, vchId: "77", word: "In Tally" }] });
  const r = await TPost.approveTallyPayroll(E(), w.env), s = await w.step();
  ok(!r.ok && !w.posts.length && !usedOf(w) && /Part 1 \(dc-tp-202610-c1-p3\)/.test(r.why || "") && /Nothing was sent/.test(r.why || ""), "p3 booked by a re-send after the read: p4 not sent, said: " + r.why);
  ok(s.step === "ask" && /was not used/.test(s.words) && /Deleted in Tally – post again/.test(s.words), "the release no longer counts: the step asks for a new word after a fresh look: " + s.words);
}
{
  // a new posting of p3 made after it was held (a Retry), answered with a voucher created
  const { w, readAt } = await released();
  w.jobs.push({ id: "j-pa-0009", status: "done", company: "ZZ Made Up Traders", created_at: iso(readAt - 100), updated_at: iso(readAt - 50), results: [{ id: id(3), ok: false, created: 1, exceptions: 0 }] });
  w.idRows.push({ job_id: "j-pa-0009", fincom_id: id(3), created_at: iso(readAt - 100), accepted_at: null, matched_at: null, reply_vch: null });
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && !usedOf(w), "a second posting of p3 that created a voucher: p4 not sent: " + r.why);
}
{
  // FinCom's read-back matched p2 (matched_at), or Tally's reply named a voucher (reply_vch), or Tally accepted it again
  for (const [k, v] of [["matched_at", () => iso(Date.now())], ["reply_vch", () => "1234"], ["accepted_at", () => iso(Date.now() + 60000)]]) {
    const { w } = await released();
    w.idRows[1][k] = v();
    const r = await TPost.approveTallyPayroll(E(), w.env);
    ok(!r.ok && !w.posts.length && !usedOf(w) && /dc-tp-202610-c1-p2/.test(r.why || ""), "p2's id row has " + k + " since it was held: p4 not sent: " + r.why);
  }
}
{
  // the cloud not readable just now: never read toward sending
  const { w } = await released();
  const api = w.g.Cloud.api;
  w.g.Cloud.api = async (p) => { if (/^tally_post_ids/.test(String(p)) && w.log.includes("entry_claim")) throw new Error("network down"); return api(p); };
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && !usedOf(w) && /could not read/i.test(r.why || "") && w.log.includes("entry_release"), "FinCom's cloud not readable after the claim: nothing sent, the entry released: " + r.why);
}
console.log("6. the release read again after the claim: two pages never send it twice");
{
  // another page used the release between this page's read and its claim
  const { w } = await released({ onRpc: async (fn, a, drafts) => { if (fn === "entry_claim" && drafts[id(3)].postAgain && drafts[id(3)].postAgain.confirmedAt) { const d = JSON.parse(JSON.stringify(drafts[id(3)])); d.postAgain.usedAt = iso(Date.now()); d.postAgain.usedFor = [id(4)]; drafts[id(3)] = d; } } });
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && /already used|another/i.test(r.why || "") && w.log.includes("entry_release"), "the release used by another page meanwhile: nothing sent, said: " + r.why);
}
{
  const { w } = await released({ onRpc: async (fn, a, drafts) => { if (fn === "entry_claim" && drafts[id(3)].postAgain && drafts[id(3)].postAgain.confirmedAt) { const d = JSON.parse(JSON.stringify(drafts[id(3)])); d.postAgain.confirmedAt = iso(Date.now() + 9000); drafts[id(3)] = d; } } });
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length, "the release confirmed again elsewhere meanwhile: nothing sent: " + r.why);
}
console.log("7. every copy withdrawn before any is saved as retired; the cloud's wait said plainly");
{
  const busy = { ok: false, busy: true, error: "a check of Tally of its own is not settled yet" };
  const { w } = await released({ before: (w) => { delete w.drafts[id(2)].retiredBy; }, withdraw: (a) => (a.p_id === id(3) ? busy : null) });
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && !w.drafts[id(2)].retiredBy && !w.drafts[id(3)].retiredBy, "p3 cannot be withdrawn yet: neither p2 nor p3 saved as retired: " + JSON.stringify(w.drafts[id(2)].retiredBy || null));
  ok(/Tally computer/.test(r.why || "") && /nothing (is|will be) sent twice/i.test(r.why || "") && /FinCom Bridge is running/.test(r.why || "") && !/settles that by itself/.test(r.why || ""), "the cloud's wait said as what FinCom waits for: " + r.why);
}
console.log("8. the words");
{
  // a release marked used, then the page closed before anything was sent: never "FinCom sent p4"
  const { w } = await released();
  Object.assign(w.drafts[id(3)].postAgain, { usedAt: iso(Date.now()), usedFor: [id(4)] });
  let s = await w.step();
  ok(s.step === "ask" && !/FinCom sent dc-tp-202610-c1-p4/.test(s.words) && /nothing was sent/i.test(s.words), "used but never sent (no draft, no posting of p4): said so: " + s.words);
  w.jobs.push({ id: "j-pa-0010", status: "done", company: "ZZ Made Up Traders", created_at: iso(Date.now()), results: [] });
  w.idRows.push({ job_id: "j-pa-0010", fincom_id: id(4), created_at: iso(Date.now()) });
  s = await w.step();
  ok(s.step === "ask" && !/nothing was sent/i.test(s.words) && /p4/.test(s.words), "a posting of p4 in FinCom's cloud with no draft: not called unsent: " + s.words);
}
{
  const w = world();
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000);
  const s = await w.step();
  ok(s.step === "notseen" && !/accept it in Tally instead/.test(s.words) && /only one/i.test(s.words) && /delete/i.test(s.words), "not seen: never ‘accept it’ for many copies; accept only one and delete the others: " + s.words);
  w.month.parts[id(2)] = { found: true, no: "77", employees: [] };
  const s2 = await w.step();
  ok(s2.step === "seen" && /delete the other/i.test(s2.words), "seen: the other copies still set aside are to be deleted: " + s2.words);
}
{
  const r = TPost.softParked({ ok: false, why: "Not posted. " + TPost.PARKED_WARN, proof: [{ id: "x", words: "Part 1: set aside. " + TPost.PARKED_WARN }] });
  ok(!/Leave the copy/.test(r.why + r.proof[0].words) && r.why.includes(TPost.PARKED_SOFT) && r.proof[0].words.includes(TPost.PARKED_SOFT) && TPost.softParked("a " + TPost.PARKED_WARN) === "a " + TPost.PARKED_SOFT,
    "while ‘post again’ is shown, “leave the copy as it is” is said softer (the rule kept): " + r.why);
}
console.log("9. re-review of fa249c976");
{
  // Tally's accepted_at on a copy's own row ~30 s after FinCom held it (a slow office clock; the cloud stamping late): before
  // the day read, so the read itself covers it: the release still goes
  const { w } = await released();
  w.idRows[2].accepted_at = iso(TPost.heldAtOf(w.drafts[id(3)]) + 30000);
  w.idRows[1].created_at = iso(TPost.heldAtOf(w.drafts[id(2)]) + 20000);
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && sent(w) === id(4), "server stamps a little after the browser's held time but before the day read: the one fresh copy goes: " + (r.words || r.why));
}
{
  const { w, readAt } = await released();
  w.idRows[2].accepted_at = iso(readAt + 1000);
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && /accepted a posting of it after Tally’s day was read/.test(r.why || ""), "accepted_at after the day read: stops: " + r.why);
}
{
  // the confirm not kept by FinCom's cloud: the page's own copy of the draft not changed either (never a release in memory)
  let fail = false;
  const w = world({ saveFail: () => fail });
  await TPost.approveTallyPayroll(E(), w.env);
  const tWord = Date.now() + 1000;
  fail = true;
  const a0 = await w.say("Deleted them", tWord);
  ok(!a0.ok && /Not kept/.test(a0.why) && !(w.drafts[id(3)].postAgain), "the word not kept: the draft in memory not changed: " + JSON.stringify(w.drafts[id(3)].postAgain || null));
  fail = false; await w.say("Deleted them", tWord); w.month.dayAt[DAY] = iso(tWord + 4000);
  fail = true;
  const c = await w.confirm("Deleted them", tWord + 5000), s = await w.step();
  ok(!c.ok && /Not kept/.test(c.why) && !(w.drafts[id(3)].postAgain || {}).confirmedAt && s.step === "notseen", "the confirm not kept: no confirmedAt in memory, still the second step: " + s.step);
}
{
  // the earlier posting not readable while retiring: nothing retired with no withdrawal, nothing sent
  let down = false;
  const { w } = await released({ p1: {}, jobsDown: () => down });
  down = true;
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && !w.drafts[id(3)].retiredBy && /Nothing was sent/.test(r.why || ""), "the posting not readable when withdrawing: p3 not retired, nothing sent: " + r.why);
}
{
  const m = TPost.parkedResendOk({ id: id(3), sent: { missingMaster: true, bridgeVer: "2.5.32", sentAt: "x" } }, { version: "2.5.32" }, { copies: 3 });
  const soft = TPost.softParked(m.why);
  ok(/accept only ONE copy/.test(soft) && /delete the others/.test(soft) && !/accept the copy there;/.test(soft), "a missing master, softened while the card is shown: accept only one copy: " + soft);
}

console.log((fails ? fails + " FAILED" : "all " + n + " passed"));
process.exit(fails ? 1 : 0);
