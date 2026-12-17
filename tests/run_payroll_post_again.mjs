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
    Drafts: { get: (cid, i) => drafts[i] || null, load: async () => Object.values(drafts), save: async (cid, d, what) => { drafts[d.id] = JSON.parse(JSON.stringify(d)); log.push("save " + d.id + ": " + what); return true; } },
  };
  const exc = (k, extra) => Object.assign({ id: id(k), ok: false, accepted: true, needsReview: true, outcomeUnknown: true, created: 0, altered: 0, errors: 0, exceptions: 1, batchN: 1, message: SAID }, extra || {});
  const jobs = o.jobs || [{ id: "j-pa-0003", status: "done", company: "ZZ Made Up Traders", created_at: "2026-12-16T11:59:39Z",
    results: [exc(1, o.p1 || { message: SAID + ": Cost Centre 'Asha Verma' does not exist!", lineError: ["Cost Centre 'Asha Verma' does not exist!"] }), exc(2), exc(3)] }];
  const answer = o.answer || ((v) => ({ id: v.id, ok: true, created: 1, vchId: "9" + posts.length, vchNumber: "PR-" + posts.length, word: "In Tally" }));
  const g = { tallyVia: () => "cloud", Bridge: { st: { version: "2.5.32" }, post: async (pl) => { posts.push(pl); log.push("post " + pl.vouchers.map((v) => v.id).join(",")); return { ok: true, results: [answer(pl.vouchers[0], posts.length)] }; } },
    TCloud: { on: () => true, has: () => true, postThrough: () => ({ version: o.version || "2.5.32", computer: "MADEUP-PC" }), rpc: async (fn, a) => { rpcs.push(fn + " " + (a.p_id || (a.p_days || []).join(","))); return { ok: true }; } },
    Cloud: { api: async (p) => (/^night_entries/.test(String(p)) ? [JSON.parse(JSON.stringify(E()))] : jobs) } };
  const rpc = async (fn) => { log.push(fn); return { ok: true }; };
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
  return { log, drafts, posts, rpcs, env, A, g, month, ask, step, say, confirm };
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

console.log((fails ? fails + " FAILED" : "all " + n + " passed"));
process.exit(fails ? 1 : 0);
