// node tests/run_asks_norepeat.mjs - "repeat things should not be asked from the client" (the owner, 29-Dec-2026). Daily
// Check's questions (server/_shared/nightchecks.js, server/_shared/asks.js) on made-up books only:
//   1. one bank line in two statements of one account (a statement uploaded twice): one finding, never two; the copy a
//      person or FinCom already worked (ready, a suggestion) decides; two equal lines inside ONE statement stay two
//   2. one question per pattern: lines to the same counterparty (the bank's key, not the bank's name) share a group key,
//      and the group's question names how many and how much; other kinds group by party
//   3. FinCom's learning (ml_predictions): a client whose model is shown makes the line a staff suggestion (Needs you),
//      never a client question; >= 98% + the owner's switch: "Filled by FinCom"; below the bar: still asked
//   4. no line silent: every bank line ends in exactly one finding, with exactly one state
//   5. asks.js: only a group's first question goes in the message, never its other lines one by one
import { run } from "../server/_shared/nightchecks.js";
import { sendable, message } from "../server/_shared/asks.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; if (!c) { fails++; console.log("  FAIL " + w); } else if (process.env.VERBOSE) console.log("  ok   " + w); };
const eq = (a, b, w) => ok(JSON.stringify(a) === JSON.stringify(b), w + (JSON.stringify(a) === JSON.stringify(b) ? "" : " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"));

const TODAY = "20261122";
const under = { "HDFC Bank": "Bank Accounts", "Rent": "Indirect Expenses", "Sample Retail": "Sundry Debtors", "Sales": "Sales Accounts", "Office Rent": "Indirect Expenses" };
const groups = { "Bank Accounts": "Current Assets", "Sundry Debtors": "Current Assets", "Indirect Expenses": "" };
const base = (rows, more = {}) => Object.assign({ today: TODAY, books: { vouchers: [], under, groups, map: {}, gstin: {} }, ledgers: Object.keys(under), bills: [], twob: [], rules: [], prior: [], ledgersFor: {},
  bank: { accounts: [{ id: "a1", ledger: "HDFC Bank", name: "HDFC", last4: "2231" }], rows } }, more);
let k = 0;
const line = (o) => Object.assign({ id: "r" + (++k), acct: "a1", sid: "s1", date: "20261102", narr: "UPI/MADEUP/" + k, debit: 0, credit: 0, ledger: "", state: "attention" }, o);
const bankF = (r) => r.findings.filter((f) => f.kind === "bank_no_bill");

// ---------------------------------------------------------------- 1. the same line in two statements
{
  const fp = (i) => "a1|2026-11-0" + i + "|0|5000|100000|upi 1234" + i;
  const rows = [];
  // statement s1 and the same file again as s2: three lines each
  for (let i = 1; i <= 3; i++) rows.push(line({ sid: "s1", id: "s1-" + i, fp: fp(i), date: "2026110" + i, credit: 5000, dec: { name: "Kotak Mahindra", key: "upi:payer" + i + "@bank", mode: "UPI" } }));
  for (let i = 1; i <= 3; i++) rows.push(line({ sid: "s2", id: "s2-" + i, fp: fp(i), date: "2026110" + i, credit: 5000, dec: { name: "Kotak Mahindra", key: "upi:payer" + i + "@bank", mode: "UPI" },
    state: i === 2 ? "suggested" : i === 3 ? "ready" : "attention", ledger: i === 2 ? "Suspense" : i === 3 ? "Sales" : "" }));
  const f = bankF(run(base(rows)));
  eq(f.length, 2, "1. three lines in two statements: two findings (the third is ready in the second statement)");
  eq(f.filter((x) => x.facts.row === "s1-1").length + f.filter((x) => x.facts.row === "s2-1").length, 1, "1. a line both statements leave open: one finding, not two");
  eq(f.find((x) => x.facts.fp === fp(2)).state, "you", "1. a line FinCom suggested in one statement: Needs you (the suggestion), never also asked from the other copy");
  ok(!f.some((x) => x.facts.fp === fp(3)), "1. a line ready in one statement: nothing in the other");
  // two equal lines in ONE statement (two payments of the same amount the same day) stay two
  const two = [line({ sid: "s1", id: "x1", fp: "same", credit: 700, dec: { name: "A", key: "upi:a@b" } }), line({ sid: "s1", id: "x2", fp: "same", credit: 700, dec: { name: "A", key: "upi:a@b" } })];
  eq(bankF(run(base(two))).length, 2, "1. two equal lines inside one statement: two findings");
  // no fp kept (older statements): the line's own fields make it
  const old = [line({ sid: "s1", id: "o1", date: "20261103", credit: 900, balance: 10, narr: "NEFT X" }), line({ sid: "s2", id: "o2", date: "20261103", credit: 900, balance: 10, narr: "NEFT X" })];
  eq(bankF(run(base(old))).length, 1, "1. without fp: the date, amounts, balance and narration make the line");
}

// ---------------------------------------------------------------- 2. one question per pattern
{
  const rows = [];
  // 14 rent payments to one landlord (the same UPI key), one month apart-ish
  for (let i = 0; i < 14; i++) rows.push(line({ date: "2026" + String(1 + (i % 10)).padStart(2, "0") + String(1 + i).padStart(2, "0"), debit: 25000, narr: "UPI/LANDLORD/" + i, dec: { name: "Sample Landlord", key: "upi:landlord@bank", mode: "UPI" } }));
  // two different payers whose bank is the same name: never one group
  rows.push(line({ credit: 1200, dec: { name: "Kotak Mahindra", key: "upi:payera@kotak", mode: "UPI" } }), line({ credit: 1300, dec: { name: "Kotak Mahindra", key: "upi:payerb@kotak", mode: "UPI" } }));
  // money in from the landlord: another direction, another question
  rows.push(line({ credit: 500, dec: { name: "Sample Landlord", key: "upi:landlord@bank", mode: "UPI" } }));
  const f = bankF(run(base(rows))), rent = f.filter((x) => x.facts.party === "Sample Landlord" && x.facts.dir === "out");
  eq(rent.length, 14, "2. fourteen rent payments: fourteen findings (each line still kept)");
  eq(new Set(rent.map((x) => x.facts.gk)).size, 1, "2. ...with one group key");
  ok(rent.every((x) => x.facts.gn === 14), "2. ...each knows its group has 14 lines");
  ok(/^14 payments to Sample Landlord/.test(rent[0].facts.gtext) && /₹3,50,000/.test(rent[0].facts.gtext) && /what are they for\?/.test(rent[0].facts.gtext), "2. the group's question: how many, to whom, how much (" + rent[0].facts.gtext + ")");
  ok(/from 01-Jan to 10-Oct/.test(rent[0].facts.gtext), "2. one year: dates without the year (" + rent[0].facts.gtext.slice(0, 60) + ")");
  ok(rent[0].facts.gtext.length <= 1000, "2. the group's question fits a question (1,000 letters)");
  const kot = f.filter((x) => x.facts.party === "Kotak Mahindra");
  eq(new Set(kot.map((x) => x.facts.gk)).size, 2, "2. two payers through the same bank: two groups (the bank's key, not its name)");
  ok(!kot[0].facts.gtext || kot[0].facts.gtext === kot[0].facts.ask_text, "2. a group of one: its own question");
  // (review) a key the bank made from the narration, a cheque, no name: each its own question, never grouped
  const loose = bankF(run(base([line({ debit: 900, narr: "CHQ 001", dec: { name: "", key: "narr:chq", mode: "CHQ" } }), line({ debit: 901, narr: "CHQ 002", dec: { name: "", key: "narr:chq", mode: "CHQ" } }), line({ debit: 902, narr: "CASH DEP" }), line({ debit: 903, narr: "CASH DEP" })])));
  ok(loose.length === 4 && loose.every((x) => !x.facts.gk), "2. lines keyed on the narration or with no name: never grouped (" + loose.map((x) => x.facts.gk || "-").join(",") + ")");
  const back = f.find((x) => x.facts.party === "Sample Landlord" && x.facts.dir === "in");
  ok(back.facts.gk !== rent[0].facts.gk, "2. money in from the same party: its own question");
  // no narration: one question per party and voucher type
  const V = (id, date, party, amt) => ({ id, date, type: "Receipt", no: id, ref: "", party, narr: "", ent: [{ l: "HDFC Bank", a: -amt }, { l: party, a: amt }] });
  const r2 = run(base([], { books: { vouchers: [V("n1", "20261001", "Sample Retail", 110000), V("n2", "20261008", "Sample Retail", 120000), V("n3", "20261015", "Sample Retail", 130000)], under, groups, map: {}, gstin: {} } }));
  const nn = r2.findings.filter((x) => x.kind === "no_narration");
  eq(nn.length, 3, "2. three receipts with no narration: three findings");
  ok(new Set(nn.map((x) => x.facts.gk)).size === 1 && /^3 receipts from Sample Retail/.test(nn[0].facts.gtext), "2. ...one question (" + (nn[0] && nn[0].facts.gtext) + ")");
}

// ---------------------------------------------------------------- 3. FinCom's learning first
{
  const rows = [line({ id: "m1", fp: "fp-m1", debit: 4100, dec: { name: "Sample Power", key: "name:samplepower", mode: "NEFT" } }), line({ id: "m2", fp: "fp-m2", debit: 4200, dec: { name: "Other Co", key: "name:otherco", mode: "NEFT" } })];
  const p = { "fp-m1": { ledger: "Office Rent", certainty: 0.991 }, "fp-m2": { ledger: "Not A Ledger", certainty: 0.995 } };
  const shown = { all_top1: 0.86, threshold98: 0.97, at98: { n: 40, accuracy: 0.99 } };
  let f = bankF(run(base(rows, { ml: { m: shown, p } })));
  let m1 = f.find((x) => x.facts.row === "m1");
  eq(m1.state, "you", "3. the client's model is shown (top-1 86%): a staff suggestion, not a client question");
  ok(m1.candidates.length === 1 && m1.candidates[0].t === "ml" && m1.candidates[0].ledger === "Office Rent", "3. ...the guess is the one choice (" + JSON.stringify(m1.candidates) + ")");
  eq(f.find((x) => x.facts.row === "m2").state, "ask", "3. a guess naming a ledger not in Tally: no guess, still asked");
  const below = bankF(run(base(rows, { ml: { m: { all_top1: 0.86 }, p: { "fp-m1": { ledger: "Office Rent", certainty: 0.874 } } } }))).find((x) => x.facts.row === "m1");
  eq(below.candidates[0].label, "FinCom's guess: Office Rent · 87%", "3. under 98% (the model shown): \"FinCom's guess\" with its certainty");
  ok(m1.candidates[0].label === "FinCom's guess, 98% sure: Office Rent" && !/Filled/.test(m1.candidates[0].label), "3. >= 98% on a proven model: \"FinCom's guess, 98% sure\" (nothing is filled in by the night)");
  // (review) the person picks the guess on Needs you: the next night makes the line's entry from it (never silently unposted)
  const pr = [{ kind: "bank_no_bill", key: m1.key, state: "resolved", decided: true, evidence: m1.candidates }];
  const r3 = run(base(rows, { ml: { m: shown, p }, prior: pr }));
  const m1b = bankF(r3).find((x) => x.facts.row === "m1"), e1 = r3.entries.find((e) => e.finding_key === "bank_no_bill|" + m1.key);
  ok(m1b.state === "resolved" && e1 && e1.source === "bank_self_answer" && e1.voucher.against === "Office Rent" && e1.voucher.bank === "HDFC Bank" && e1.reason === "FinCom's guess, picked", "3. the guess picked by a person: the next night makes the bank line's entry to Office Rent (" + JSON.stringify(e1 && { r: e1.reason, a: e1.voucher.against }) + ")");
  const hp = [{ kind: "bank_no_bill", key: m1.key, state: "resolved", decided: true, evidence: [{ t: "history", ref: "hist:name:samplepower:Rent:r1", label: "Before: Rent", ledger: "Rent" }] }];
  ok(run(base(rows, { prior: hp })).entries.some((e) => e.voucher.against === "Rent"), "3. an earlier choice (hist:) picked: its entry too");
  ok(!run(base(rows, { prior: [Object.assign({}, pr[0], { undone: true })] })).entries.length && !run(base(rows, { prior: [Object.assign({}, pr[0], { decided: false })] })).entries.length, "3. undone, or not a person's pick: no entry");
  f = bankF(run(base(rows, { ml: { m: { all_top1: 0.42, threshold98: null, at98: { n: 0 } }, p } })));
  eq(f.find((x) => x.facts.row === "m1").state, "ask", "3. a model below the bar (top-1 42%, not proven): the app shows nothing, so the client is asked");
  f = bankF(run(base(rows, { ml: { m: { all_top1: 0.5, threshold98: 0.95, at98: { n: 30, accuracy: 0.985 } }, p: { "fp-m1": { ledger: "Office Rent", certainty: 0.97 } } } })));
  eq(f.find((x) => x.facts.row === "m1").state, "ask", "3. proven at 98% but this line at 97% (and the model under the bar): asked");
  f = bankF(run(base(rows)));
  ok(f.every((x) => x.state === "ask"), "3. no learning read: asked as before");
}

// ---------------------------------------------------------------- 4. no line silent
{
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push(line({ sid: i < 40 ? "s1" : "s2", id: "z" + i, fp: "fpz" + (i % 40), debit: i % 2 ? 1000 + (i % 40) : 0, credit: i % 2 ? 0 : 2000 + (i % 40), state: i % 7 === 0 ? "suggested" : "attention", ledger: i % 7 === 0 ? "Rent" : "", dec: { name: "P" + (i % 5), key: "upi:p" + (i % 5) } }));
  const f = bankF(run(base(rows)));
  const fps = new Set(rows.map((r) => r.fp));
  eq(f.length, fps.size, "4. every distinct bank line ends in exactly one finding (" + f.length + " of " + fps.size + ")");
  ok(f.every((x) => ["ask", "you", "resolved"].includes(x.state)), "4. each with one state");
}

// ---------------------------------------------------------------- 5. the message: a group's first question only
{
  const F = (id, st, gof, text) => ({ state: "ask", ask: { id, state: st, text, group_of: gof || null } });
  const fs = [F("h1", "draft", null, "14 payments to Sample Landlord: what are they for?"), F("m1", "draft", "h1", "₹25,000 paid to Sample Landlord on 01-Jan"), F("m2", "draft", "h1", "₹25,000 paid on 02-Feb"), F("s1", "draft", null, "Please send the bank statement for Oct 2026.")];
  eq(sendable(fs, null).map((f) => f.ask.id), ["h1", "s1"], "5. sendable: a group's head and the single question, never the group's other lines");
  const m = message({ name: "Sample Traders" }, sendable(fs, null), { firm: "Sample & Co" });
  ok(/1\. 14 payments/.test(m.text) && /2\. Please send/.test(m.text) && !/02-Feb/.test(m.text), "5. the message numbers two questions");
}

console.log(fails ? fails + " of " + n + " failed" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
