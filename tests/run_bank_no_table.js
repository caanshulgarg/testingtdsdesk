// node tests/run_bank_no_table.js - a statement's account number against its bank account: the table (next-fix-basics-2,
// review 9). Made-up numbers only.
// The rule (src/js/96-bank-decide.js bankStNo / bankNoCmp): every printed number is read into known digits and unknown
// places (X x * # • ● and dots that are more than one separator are unknown; spaces, dashes, slashes and single dots only
// separate), laid on the account's known digits (place by place when the lengths agree; else its first digits from the
// start and every other digit from the end), and ANY known digit that is not the account's at its place means "not this
// account" (asked, never posted); a number none of whose digits can be placed for sure is asked too.
// It runs the BUILT lazy part (TDSDESK_SITE, default ../app/dist-test: assets/96-bank-decide-*.js) with the helpers of
// src/js/60-choices.js; BANKNO_SRC=<a 96-bank-decide.js source> runs that file instead (to see an older commit red).
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const SITE = path.resolve(__dirname, process.env.TDSDESK_SITE || path.join("..", "app", "dist-test"));
let file = process.env.BANKNO_SRC;
if (!file){ const dir = path.join(SITE, "assets"); const f = fs.readdirSync(dir).find(x => /^96-bank-decide-.*\.js$/.test(x)); if (!f){ console.log("FAIL no built lazy part 96-bank-decide in " + dir); process.exit(1); } file = path.join(dir, f); }
const ch = fs.readFileSync(path.join(ROOT, "src", "js", "60-choices.js"), "utf8");
const helper = name => { const m = ch.match(new RegExp("^function " + name + "\\([\\s\\S]*?\\n(?=function |//|const |/\\*)", "m")); if (!m) throw new Error("no " + name + " in 60-choices.js"); return m[0]; };
// (d977cadb9, 14-Dec-2026: bankLedsOf keeps its answer keyed on S.books, Ledgers.ver and Ledgers.st: no client open here)
const ctx = {console, S: {}, Ledgers: {chain: () => [], list: () => [], st: {}}, choiceGet: (co, k) => (co && co.choices && co.choices[k]) || null};
vm.createContext(ctx);
vm.runInContext(["bankDigits", "bankFullNo", "bankNo0", "bankNmK", "bankWords", "bankLedOwner"].map(helper).join("\n"), ctx);
vm.runInContext(fs.readFileSync(file, "utf8"), ctx, {filename: file});
let fails = 0, oks = 0;
const ok = (c, w) => { if (c) oks++; else { fails++; console.log("  FAIL " + w); } };
const X = ctx;
console.log("bank number table on " + path.relative(ROOT, file));

// 1. the number against ONE account: bankNoFits(account, bankStNo(printed)) -> true (fits), false (asked), null (nothing printed)
const A = {acct: "001122334455", last4: "4455"};          // a full number with leading zeros
const B = {acct: "", last4: "4455"};                      // known only by its last 4
const C = {acct: "XXXXXXXX4455", last4: "4455"};          // a stored mask
const D = {acct: "1122334455", last4: "4455"};            // a full number, no leading zeros
const E = {acct: "54189036189", last4: "6189"};
const FIT = [
  [A, "001122334455", true], [A, "0011 2233 4455", true], [A, "0011-2233-4455", true], [A, "0011/2233/4455", true],
  [A, "0011.2233.4455", true], [A, "XXXXXXXX4455", true], [A, "XXXX XXXX 4455", true], [A, "****4455", true],
  [A, "##########55", true], [A, "XXXX XXXX 99XX", false], [A, "XXXXX9XXXXXX", false], [A, "XXXX XXXX 44XX", true],
  [A, "XXXX 99XX XXXX 4455", false], [A, "##99##334455", false], [A, "####-99##-4455", false], [A, "9911/22/334455", false],
  [A, "99/11/22/33/4455", false], [A, "XXXXXXXXX9X55", false], [A, "0011XXXXXX55", true], [A, "1122XXXX4455", true],
  [A, "0011XX4455", true], [A, "0011XXXX", true], [A, "1234....4455", false], [A, "0011....4455", true], [A, "2233....4455", false],
  [A, "A/c No. 0011 2233 4455 (SB)", true], [A, "XXXX1234 - Main Br", false], [A, "ZETA0001234 XXXXXXXX4455", true],
  [A, "XXXXXXXX4455 Br 0263", true], [A, "A/c # 001122334455", true], [A, "XXXXXXXXXXXX", null], [A, "4455", true],
  [A, "9955", false], [A, "55", true], [A, "22334455", true], [A, "1122334455", true], [A, "91122334455", false],
  [A, "0263001122334455", false], [A, "XXXX001122334455", true], [A, "XX9X XXXX XXXX 4455", false], [A, "XXXX XX33 4455", true],
  [A, "•••• •••• 4455", true], [A, "●●●●●●●●9955", false],
  [A, "xxxxxxxx4455", true], [A, "0011 XXXX XXXX 4455", true], [A, "XX22XX4455", true], [A, "XX99XX4455", false],
  [A, "XXXX22XXXXXX", true], [A, "XXXX33XXXX", true], [A, "XXXX.XXXX.4455", true], [A, "0011 2233 4456", false],
  [A, "XXXX-XXXX-4X55", true], [A, "XXXX-XXXX-9X55", false], [A, "X0XXXXXXXXXX4455", true], [A, "1XXXXXXX4455", true],
  [B, "XXXX XXXX 99XX", false], [B, "XXXXXXXX9X55", false], [B, "XXXX XXXX 9955", false], [B, "XXXX XXXX 44XX", true],
  [B, "XXXXXXXX4455", true], [B, "001122334455", true], [B, "556677889900", false], [B, "99XXXXXXXXXX", false],
  [B, "XXXXXXXXXXXX", null], [B, "4455", true], [B, "9911/22/334455", true], [B, "1234....9455", false],
  [C, "XXXX XXXX 99XX", false], [C, "XXXXXXXX4455", true], [C, "0011XXXX4455", true], [C, "XXXXXXXX9X55", false], [C, "XXXX4455", true],
  [D, "001122334455", true], [D, "XXXX XXXX 44XX", true], [D, "00XXXXXX4455", true], [D, "XXXXXX4455", true], [D, "XXXXXX9455", false],
  [E, "036189", true], [E, "XXXXXXX6189", true], [E, "XXXXXXX6188", false],
  // (review 10, 1) first digits that reach into the last 4 places are laid on the last 4 too
  [B, "9988776633X5", false], [B, "9X55", false], [B, "99999999X5", false], [B, "998877664455", true], [B, "99887766X455", true],
  [C, "1234567X55", false], [C, "99887766553X55", false], [C, "12345674X55", true],
  // (review 10, 2) runs of dots at the start or the end are unknown places, never dropped
  [A, "......334455", true], [A, "334455......", false], [A, "4455........", false], [A, "5...........", false], [A, "0011........", true],
  // (review 10, low 4 and 7) other dashes, commas: separators; ? _ ∗, look-alike X letters and …: unknown places
  [A, "0011–2233–4455", true], [A, "9911–22–334455", false], [A, "9911—22—334455", false], [A, "9911−22−334455", false],
  [A, "9911,22,334455", false], [A, "1234_334455", false], [A, "????????4455", true], [A, "1234????4455", false],
  [A, "∗∗∗∗∗∗∗∗4455", true], [A, "ХХХХХХХХ4455", true], [A, "хххххххх9955", false],
  [A, "1234…4455", false], [A, "0011…4455", true],
];
const show = a => a.acct || "last4 " + a.last4;
for (const [acc, raw, want] of FIT){
  const before = JSON.stringify(acc), n = X.bankStNo(raw), got = X.bankNoFits(acc, n), again = X.bankNoFits(acc, X.bankStNo(raw));
  ok(got === want && again === got && JSON.stringify(acc) === before, "account " + show(acc) + ", printed '" + raw + "': " + JSON.stringify(want) + " (got " + JSON.stringify(got) + ", read " + JSON.stringify({full: n.full, pat: n.pat, tail: n.tail}) + ")");
}
// how a number is read
const RD = [["##99##334455", {full: "", masked: true, pat: "XX99XX334455"}], ["9911/22/334455", {full: "991122334455", masked: false}],
  ["1234....4455", {full: "", masked: true, pat: "1234XXXX4455"}], ["0011.2233.4455", {full: "001122334455"}], ["A/c # 0011 2233 4455", {full: "001122334455"}],
  ["XXXX1234 - Main Br", {full: "", tail: "1234"}], ["ZETA0001234 0011 2233 4455", {full: "001122334455"}], ["XXXXXXXXXXXX Br 0575", {none: true}],
  ["......334455", {full: "", masked: true, pat: "XXXXXX334455"}], ["334455......", {full: "", masked: true, pat: "334455XXXXXX"}],
  ["....7X224455", {full: "", masked: true, pat: "XXXX7X224455"}], ["5...........", {full: "", masked: true, pat: "5XXXXXXXXXXX"}],
  ["9911–22–334455", {full: "991122334455"}], ["1234…4455", {full: "", masked: true}], ["A/c 0011 2233 4455.", {full: "001122334455"}]];
for (const [raw, want] of RD){ const n = X.bankStNo(raw), pv = k => k === "pat" ? String(n.pat).replace(/[x*\u2022#\u25cf]/gi, "X") : n[k]; ok(Object.entries(want).every(([k, v]) => pv(k) === v), "read '" + raw + "' as " + JSON.stringify(want) + " (" + JSON.stringify(n) + ")"); }

// 2. the client's other accounts: a number that may be another account's too is asked (bankStmtCheck)
const co = (accs) => ({id: "zzt", name: "ZZ Table Traders", bankAccounts: accs.map((a, i) => Object.assign({id: "a" + (i + 1), bank: "Zeta Bank"}, a)), choices: {}});
const CHK = [
  [[A, {acct: "", last4: "4499"}], "XXXX XXXX 44XX", "number"],
  [[A, {acct: "009988334455", last4: "4455"}], "XXXXXXXX4455", "number"],
  [[A], "XXXXXXXX4455", null],
  [[{acct: "0012345678", last4: "5678"}, {acct: "12345678", last4: "5678"}], "0012345678", "number"],
  [[{acct: "", last4: "6189"}, E], "036189", "number"],
  [[A, {acct: "", last4: "4455"}], "XXXXXXXX4455", "number"],
  [[A, {acct: "556677889900", last4: "9900"}], "XXXXXXXX4455", null],
  [[A, {acct: "556677889900", last4: "9900"}], "0011/2233/4455", null],
  [[A, {acct: "", last4: "9455"}], "XXXX XXXX X455", "number"],
  // (review 10, 2 and 7) another account's mask with dots before it; a mask whose middle digits rule the other account out
  [[B, {acct: "998877224455", last4: "4455"}], "....7X224455", "number"],
  [[A, {acct: "009988774455", last4: "4455"}], "XXXX22XX4455", null], [[A, {acct: "009988774455", last4: "4455"}], "XXXX 22XX 4455", null],
  [[A, {acct: "009988774455", last4: "4455"}], "XX11XXXX4455", null], [[A, {acct: "009988774455", last4: "4455"}], "XXXX88XX4455", "number"],
  // (review 10, low 2) another account that is this one with one more digit before it: may be it
  [[A, {acct: "9001122334455", last4: "4455"}], "0011XXXX4455", "number"],
];
for (const [accs, raw, want] of CHK){
  const c = co(accs), r = X.bankStmtCheck(c, c.bankAccounts[0], raw, "");
  ok((r ? r.why : null) === want, "accounts " + accs.map(show).join(" + ") + ", printed '" + raw + "': " + (want ? "asked" : "fits") + " (" + JSON.stringify(r && {why: r.why, other: r.other && r.other.id}) + ")");
}

// 3. the decision for the press (bankLedgerDecide): the findings' shapes, never ready or auto against a digit that is not
// the account's or the confirmed ledger's
const L = (name, acNo) => ({name, group: "Bank Accounts", acNo});
const dec = (accs, conf, leds, raw) => {
  const c = co(accs); if (conf) c.choices["bank:a1"] = {value: conf, state: "confirmed"};
  const st = {acct: raw, bank: "Zeta Bank", acctId: "a1"}, before = JSON.stringify([c, st, leds]);
  const r1 = X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, st), r2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, st);
  return {k: r1.kind + (r1.why ? ":" + r1.why : "") + (r1.mismatch ? ":ledger" : ""), same: JSON.stringify(r1) === JSON.stringify(r2) && JSON.stringify([c, st, leds]) === before, words: X.bankStmtWhy(c, c.bankAccounts[0], st)};
};
const ZL = [L("Zeta Bank", "001122334455")];
const DEC = [
  ["1a stored mask, ledger with no number", [C], "Zeta Bank", [L("Zeta Bank", "")], "XXXX XXXX 99XX", k => k === "which:number"],
  ["1a last 4 only, ledger with no number", [B], "Zeta Bank", [L("Zeta Bank", "")], "XXXX XXXX 99XX", k => k === "which:number"],
  ["1b fits two accounts", [A, {acct: "", last4: "4499"}], "Zeta Bank", ZL, "XXXX XXXX 44XX", k => k === "which:number"],
  ["2 another length, middle digits and an end", [A], "Zeta Bank", ZL, "XXXX 99XX XXXX 4455", k => k === "which:number"],
  ["3 '#' mask, no choice", [A], null, ZL, "##99##334455", k => k !== "auto" && k !== "ready"],
  ["3 '#' mask, confirmed", [A], "Zeta Bank", ZL, "####-99##-4455", k => k === "which:number"],
  ["4 slashes, another number, no choice", [A], null, ZL, "9911/22/334455", k => k === "which:number"],
  ["4 slashes, another number, confirmed", [A], "Zeta Bank", ZL, "99/11/22/33/4455", k => k === "which:number"],
  ["5 ledger's number without the zeros", [A], "Zeta Bank", [L("Zeta Bank", "1122334455")], "XXXX XXXX 44XX", k => k === "ready"],
  ["5 control", [A], "Zeta Bank", ZL, "XXXX XXXX 44XX", k => k === "ready"],
  ["7 the account's own number with slashes", [A], null, ZL, "0011/2233/4455", k => k === "auto"],
  ["11 last 4 only, 9X55", [B], "Zeta Bank", [L("Zeta Bank", "")], "XXXXXXXX9X55", k => k === "which:number"],
  ["11 another length 9X55", [A], "Zeta Bank", ZL, "XXXXXXXXX9X55", k => k === "which:number"],
  ["the full number, one exact ledger", [A], null, ZL, "001122334455", k => k === "auto"],
  ["a mask is never exact", [A], null, ZL, "XXXXXXXX4455", k => k !== "auto"],
  ["dots as a mask", [A], "Zeta Bank", ZL, "1234....4455", k => k === "which:number"],
  ["dots as a mask, never read as a full number (no choice)", [A], null, ZL, "2233....4455", k => k === "which:number"],
  ["the ledger's own masked number", [B], "Zeta Bank", [L("Zeta Bank", "XXXX4499")], "XXXXXXXX4455", k => k !== "ready"],
  ["the ledger's number against the mask's first digits", [B], "Zeta Bank", [L("Zeta Bank", "009988774455")], "0011XXXX4455", k => k !== "ready"],
  ["the ledger's number agreeing with the mask's last 4 places", [B], "Zeta Bank", [L("Zeta Bank", "009988774455")], "XXXX XXXX 44XX", k => k === "ready"],
  ["the ledger's number contradicting a middle digit", [B], "Zeta Bank", [L("Zeta Bank", "009988774455")], "XXXXX9XXXXXX", k => k !== "ready"],
  // (review 10, 1) known by its last 4 / a stored mask: first digits in the last 4 places compared
  ["last 4 only, 9988776633X5", [B], "Zeta Bank", [L("Zeta Bank", "")], "9988776633X5", k => k === "which:number"],
  ["last 4 only, 9X55", [B], "Zeta Bank", [L("Zeta Bank", "")], "9X55", k => k === "which:number"],
  ["last 4 only, 99999999X5", [B], "Zeta Bank", [L("Zeta Bank", "")], "99999999X5", k => k === "which:number"],
  ["stored mask, 1234567X55", [C], "Zeta Bank", [L("Zeta Bank", "")], "1234567X55", k => k === "which:number"],
  ["no number, the ledger's number only a last 4", [{acct: "", last4: ""}], "Zeta Bank", [L("Zeta Bank", "4455")], "99887766331X", k => k !== "ready" && k !== "auto"],
  // (review 10, 2) dots at the start or end
  ["dots before the last digits, no choice", [A], null, ZL, "......334455", k => k !== "auto" && k !== "ready"],
  ["dots after the first digits, no choice", [A], null, ZL, "334455......", k => k === "which:number"],
  ["dots after the first digits, confirmed", [A], "Zeta Bank", ZL, "4455........", k => k === "which:number"],
  ["another account's mask after dots", [B, {acct: "998877224455", last4: "4455"}], "Zeta Bank", [L("Zeta Bank", ""), L("Zeta Two", "998877224455")], "....7X224455", k => k === "which:number"],
  // (review 10, 3) a plain number that is only the end of the account's: one question, never auto
  ["only the last 6 digits printed", [A], null, ZL, "334455", k => k === "suggest"],
  ["the account's number without its zeros", [A], null, ZL, "1122334455", k => k === "auto"],
  // (review 10, 6) extra first digits that are not the ledger's
  ["extra first digits, no choice", [D], null, ZL, "991122334455", k => k !== "auto" && k !== "ready"],
  ["extra first digits, confirmed", [D], "Zeta Bank", ZL, "991122334455", k => k !== "ready"],
  ["extra first digits with spaces, no choice", [D], null, ZL, "0911 2233 4455", k => k !== "auto" && k !== "ready"],
  ["the ledger's own number, account without zeros", [D], null, ZL, "001122334455", k => k === "auto"],
  // (review 10, 7) middle digits that rule the other account out: no question
  ["middle digits rule out the other account", [A, {acct: "009988774455", last4: "4455"}], "Zeta Bank", ZL, "XXXX22XX4455", k => k === "ready"],
  ["middle digits rule out the other account (spaces)", [A, {acct: "009988774455", last4: "4455"}], "Zeta Bank", ZL, "XXXX 22XX 4455", k => k === "ready"],
  ["another bank ledger with the same digits, too short to be a full number", [{acct: "", last4: ""}], null, [L("Zeta Bank", "000009955"), L("Zeta Bank Twin", "9955")], "000009955", k => k !== "auto"],
  ["first-half digits rule out the other account", [A, {acct: "009988774455", last4: "4455"}], "Zeta Bank", ZL, "XX11XXXX4455", k => k === "ready"],
];
for (const [what, accs, conf, leds, raw, want] of DEC){ const r = dec(accs, conf, leds, raw); ok(want(r.k) && r.same, what + ": '" + raw + "' (" + r.k + (r.same ? "" : ", not the same twice or inputs changed") + ")"); }
// the words for the line, as printed and plain
const w1 = dec([A], "Zeta Bank", ZL, "XXXX XXXX 99XX").words, w2 = dec([A], "Zeta Bank", ZL, "XXX44XXX").words;
ok(/\(XXXX XXXX 99XX\)/.test(w1) && !/··99/.test(w1), "a mask said as printed, never as ··99 (" + w1 + ")");
// (review 11) a mask of another length laid from the end, where its digits are not the account's: said as printed
ok(/The digits this statement shows of its account number \(XXX44XXX\) are not this bank account’s \(··4455\)/.test(w2), "middle digits of another length, laid from the end: said as printed (" + w2 + ")");

// (review 10, low 6) Bank settings and tying at upload (src/js/60-choices.js bankFullNo): a dotted mask is not a full number
for (const [raw, want] of [["2233....4455", ""], ["0011 2233 4455", "001122334455"], ["1234\u20264455", ""], ["????22334455", ""], ["0011.2233.4455", "001122334455"], ["\u03a7\u03a7\u03a7\u03a722334455", ""], ["\u03c7\u03c7\u03c7\u03c722334455", ""]])
  ok(X.bankFullNo(raw) === want, "bankFullNo('" + raw + "') is '" + want + "' (got '" + X.bankFullNo(raw) + "')");

// 4. (review 11) ONE symmetric rule for every account (findings 1, 2, 4, 5 and 10 of review 10)
const Z1 = {acct: "", last4: "4455", bank: "Zeta Bank"}, Z1m = {acct: "XXXXXXXX4455", last4: "4455", bank: "Zeta Bank"}, O2 = {acct: "001122334455", last4: "4455", bank: "Omega Bank"};
const two = (accs, i, raw, confs, leds) => { const c = co(accs); Object.entries(confs).forEach(([k, v]) => { c.choices["bank:" + k] = {value: v, state: "confirmed"}; });
  const acc = c.bankAccounts[i], st = {acct: raw, bank: acc.bank, acctId: acc.id}, d = X.bankLedgerDecide(c, acc, null, leds, st), chk = X.bankStmtCheck(c, acc, raw, "");
  return {k: d.kind + (d.why ? ":" + d.why : "") + (d.mismatch ? ":ledger" : ""), fits: ((chk && chk.fits) || []).map(a => a.id).sort().join(","), words: X.bankStmtWhy(c, acc, st), d}; };
const OL = [L("Zeta Bank", ""), L("Omega Two", "001122334455")];
for (const z of [Z1, Z1m]) for (const raw of ["4X55", "44XX", "34X55", "4•55", "44X5", "XX55"]) for (const i of [0, 1]){
  const r = two([z, O2], i, raw, {a1: "Zeta Bank", a2: "Omega Two"}, OL);
  ok(r.k === "which:number" && r.fits === "a1,a2" && /Zeta Bank ··4455/.test(r.words) && /Omega Bank ··4455/.test(r.words) && /fits more than one/.test(r.words),
    "(1, 2) a1 " + show(z) + " and a2 001122334455, statement '" + raw + "' tied to a" + (i + 1) + ": asked, both offered by name and last 4 (" + r.k + ", fits " + r.fits + ", " + r.words + ")");
}
{ const r = two([Z1, O2], 0, "24X52", {a1: "Zeta Bank", a2: "Omega Two"}, OL); ok(r.k === "which:number" && r.fits === "", "(1) '24X52' fits neither: asked (" + r.k + ", fits " + r.fits + ")"); }
{ const r = two([Z1, O2], 0, "XXXX XXXX 9955", {a1: "Zeta Bank", a2: "Omega Two"}, OL); ok(r.k === "which:number" && r.fits === "" && !/fits/.test(r.words), "the words never say it fits when nothing fits (" + r.words + ")"); }
{ const r = two([{acct: "", last4: "9900", bank: "Zeta Bank"}, O2], 0, "XXXX44X5", {a1: "Zeta Bank", a2: "Omega Two"}, OL);
  ok(r.k === "which:number" && r.fits === "a2" && r.d.other && r.d.other.id === "a2" && /fits Omega Bank ··4455, not this bank account \(Zeta Bank ··9900\)/.test(r.words), "only another account fits: that one offered and named (" + r.k + ", " + r.words + ")"); }
// (10) the ledger's number is the account's own with or without its leading zeros: the mask laid on it in either form
for (const [acc, led, raw] of [[A, "1122334455", "0011XXXX4455"], [A, "1122334455", "00XXXXXXXX55"], [D, "001122334455", "11XXXXXX55"]]){
  const conf = dec([acc], "Zeta Bank", [L("Zeta Bank", led)], raw), none = (() => { const c = co([acc]); return X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", led)], {acct: raw, bank: "Zeta Bank", acctId: "a1"}); })();
  ok(conf.k === "ready" && none.kind === "suggest" && none.suggest === "Zeta Bank", "(10) account " + show(acc) + ", ledger " + led + ", statement '" + raw + "': ready when confirmed, suggested with no choice (" + conf.k + ", " + none.kind + " " + none.suggest + ")");
}
// (4) the mismatch words quote a full number as printed when its last 4 are the ledger's; (5) a new account's label only with 4 last digits
ok(X.bankNoSay("0911 2233 4455", "4455") === "0911 2233 4455" && X.bankNoSay("556677889900", "4455") === "··9900", "(4) a number said as printed when its last 4 are the ledger's (" + X.bankNoSay("0911 2233 4455", "4455") + ")");
{ const lz = [L("Zeta Bank", "1122334455")]; ctx.Ledgers.list = () => lz; const r = dec([B], "Zeta Bank", lz, "0911 2233 4455"); ctx.Ledgers.list = () => []; ok(r.k === "ask:ledger" && /statement’s account number \(0911 2233 4455\) is not the number of Zeta Bank/.test(r.words) && !/this account’s/.test(r.words), "(4; fix r3: the ledger's number ends with the account's 4455, so only the statement is named) the ledger's number is not the statement's: the line quotes it as printed (" + r.k + ", " + r.words + ")"); }
const nl = X.bankNoLabel || (() => "missing");
ok(nl("XX55") === "" && nl("XXXXXXXX4455") === "··4455" && nl("001122334455") === "··4455", "(5) a new account's label shows digits only when its last 4 are printed");

// 5. (review 11) brute force: every mask up to 14 places, over 3-account sets (one known only by its last 4, one by a
// stored mask, one full number with leading zeros), against an oracle written from the rule's words: FinCom never goes
// on (posts) for an account when another account also fits, and a question names every account that fits.
// (review 12) a stored mask that shows its first digits is laid from the start too; another account's whole number
// printed with digits before it ("prefix") may be it (it fits as another account, never as the statement's own)
const oracle = (acc, raw, other) => {
  const n = X.bankStNo(raw), P = n.full || n.pat || n.tail || "", L = P.length, H = n.pat ? n.head.length : 0, an = X.bankStNo(acc.acct), F = an.full;
  let forms = [];
  if (F){ let x = F; forms.push([x, 1]); while (x[0] === "0" && x.length > 1){ x = x.slice(1); forms.push([x, 1]); } for (let z = 1; F.length + z <= L; z++) forms.push(["0".repeat(z) + F, 1]); }
  else { let s = an.pat || an.tail; const l4 = String(acc.last4 || ""); if (l4.length === 4){ if (!s) s = l4; else if (s.length >= 4) s = s.slice(0, -4) + s.slice(-4).split("").map((c, i) => c === "X" ? l4[i] : c).join(""); } if (/\d/.test(s)) forms.push([s, 0, !!(an.pat && an.head)]); }
  let pre = false;
  for (const [s, closed, head] of forms) for (const fromStart of (closed || head) && H ? [0, 1] : [0]){
    let bad = 0, before = 0, hit = 0;
    P.split("").forEach((c, i) => { if (!/\d/.test(c) || bad) return; const at = fromStart && i < H ? i : s.length - L + i;
      if (at < 0 || at >= s.length){ if (closed){ if (at < 0 && !fromStart) before = 1; else bad = 1; } return; } if (/\d/.test(s[at])){ if (s[at] === c) hit++; else bad = 1; } });
    if (!bad && !before && hit >= 2) return true;
    if (!bad && before && hit === s.length && hit >= 6) pre = true;
  }
  return !!(other && pre);
};
const SETS = [
  [{acct: "", last4: "4455", bank: "Zeta Bank"}, {acct: "XXXXXXXX4455", last4: "4455", bank: "Omega Bank"}, {acct: "001122334455", last4: "4455", bank: "Kappa Bank"}],
  [{acct: "", last4: "3455", bank: "Zeta Bank"}, {acct: "XX99XXXX3455", last4: "3455", bank: "Omega Bank"}, {acct: "0000887734455", last4: "4455", bank: "Kappa Bank"}],
  // (review 12, 4) a stored mask with first digits
  [{acct: "", last4: "4455", bank: "Zeta Bank"}, {acct: "5010XXXX4455", last4: "4455", bank: "Omega Bank"}, {acct: "005010334455", last4: "4455", bank: "Kappa Bank"}],
];
let cases = 0, bad = 0, badGo = 0;
const t0 = Date.now();
for (const set of SETS){
  const c = co(set), accs = c.bankAccounts, F = set[2].acct, m = set[1].acct.replace(/X/g, "1");
  for (let L = 2; L <= 14; L++){
    const end = x => x.length >= L ? x.slice(-L) : "0".repeat(L - x.length) + x, fromS = x => x.length >= L ? x.slice(0, L) : x + "5".repeat(L - x.length);
    const srcs = [end(F), fromS(F), fromS(F.replace(/^0+/, "")), end(m), end("99887766" + set[0].last4), end(F).slice(0, L - 2) + "9" + end(F).slice(-1)];
    const seen = new Set();
    for (const src of srcs) for (let bits = 1; bits < (1 << L); bits++){
      let raw = ""; for (let i = 0; i < L; i++) raw += bits & (1 << (L - 1 - i)) ? src[i] : "X";
      if (seen.has(raw)) continue; seen.add(raw);
      for (const acc of accs){
        const O = accs.filter(a => oracle(a, raw, a.id !== acc.id)).map(a => a.id);
        cases++;
        const r = X.bankStmtCheck(c, acc, raw, ""), offered = r ? (r.fits || []).map(a => a.id) : [acc.id];
        const goesOn = !r, wrong = goesOn ? O.some(id => id !== acc.id) || !O.includes(acc.id) : (r.why === "number" && O.some(id => !offered.includes(id)));
        if (wrong){ bad++; if (goesOn) badGo++; if (bad <= 8) console.log("  FAIL brute: set " + SETS.indexOf(set) + ", '" + raw + "' tied to " + acc.id + ": oracle fits " + O.join(",") + ", FinCom " + (goesOn ? "goes on" : "offers " + offered.join(","))); }
      }
    }
  }
  // the press itself on a sample: ready only when the account is the only one the oracle fits
  for (const raw of ["4X55", "44XX", "XX55", "XXXX88773X55", "00XXXXXX4455", "XXXXXXXX3455", "0000887734455", "887734455", "99XXXXXX4455"]) for (const acc of accs){
    const cc = co(set); cc.choices["bank:" + acc.id] = {value: "Zeta Bank", state: "confirmed"};
    const d = X.bankLedgerDecide(cc, cc.bankAccounts[accs.indexOf(acc)], null, [L("Zeta Bank", "")], {acct: raw, bank: acc.bank, acctId: acc.id}), O = accs.filter(a => oracle(a, raw, a.id !== acc.id)).map(a => a.id);
    ok(d.kind !== "ready" || (O.length === 1 && O[0] === acc.id), "the press: '" + raw + "' tied to " + acc.id + " is " + d.kind + " (oracle fits " + O.join(",") + ")");
  }
}
// 6. (review 12) a stored mask knows its first places as a full number does; the ledger's number that is the account's own
// without its leading zeros; a closed number with a branch prefix before it; the words when the account has no number
{ // (1) a1 known in full, a2 a stored mask with the same first digits: the statement fits both, asked with both offered
  const accs = [{acct: "1122334455", last4: "4455", bank: "Zeta Bank"}, {acct: "1122XXXXXX", last4: "", bank: "Omega Bank"}], leds = [L("Zeta Bank", ""), L("Omega Bank", "")];
  for (const raw of ["1122XXXX", "1122XXXXXXXX", "1122 XXXX XXXX XX"]){ const r = two(accs, 0, raw, {a1: "Zeta Bank", a2: "Omega Bank"}, leds);
    ok(r.k === "which:number" && r.fits === "a1,a2" && /fits more than one/.test(r.words) && /Omega Bank/.test(r.words), "(r12 1) a1 1122334455 and a2 '1122XXXXXX', statement '" + raw + "' tied to a1: asked, both offered (" + r.k + ", fits " + r.fits + ", " + r.words + ")"); }
  ok(X.bankNoCmp(accs[1], X.bankStNo("1122XXXX")) === "yes" && X.bankNoCmp(accs[1], X.bankStNo("1199XXXX")) === "no", "(r12 1) a stored mask's first digits compared from the start ('1122XXXX' fits '1122XXXXXX', '1199XXXX' does not)");
}
// (2) the confirmed ledger's number is the account's own without its zeros; the mask shows the zeros and is shorter
for (const raw of ["0011XXXX", "00XXXXXXX", "0011 XXXX XX", "0011X"]){
  const conf = dec([A], "Zeta Bank", [L("Zeta Bank", "1122334455")], raw), none = (() => { const c = co([A]); return X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", "1122334455")], {acct: raw, bank: "Zeta Bank", acctId: "a1"}); })();
  ok(conf.k === "ready" && none.kind === "suggest" && none.suggest === "Zeta Bank" && !conf.words, "(r12 2) account 001122334455, ledger 1122334455, statement '" + raw + "': ready when confirmed, suggested (never auto) with no choice (" + conf.k + " " + conf.words + ", " + none.kind + " " + none.suggest + ")");
}
// (4) ONE account known by a stored mask with a head; the next statement prints the same digits in a mask of another length
for (const [stored, raw] of [["5010XXXX4455", "5010XXXXXX4455"], ["5010XXXX4455", "5010XXXXX4455"], ["5010XXXXXX4455", "5010XXXX4455"], ["5010XXXX4455", "5010XXXX4455"]]){
  const r = dec([{acct: stored, last4: "4455"}], "Zeta Bank", [L("Zeta Bank", "")], raw);
  ok(r.k === "ready" && !r.words, "(r12 4) one account stored '" + stored + "', statement '" + raw + "': ready (" + r.k + ", " + r.words + ")");
}
for (const raw of ["5099XXXXXX4455", "5010XXXXXX9955"]){ const r = dec([{acct: "5010XXXX4455", last4: "4455"}], "Zeta Bank", [L("Zeta Bank", "")], raw); ok(r.k === "which:number", "(r12 4) stored '5010XXXX4455', statement '" + raw + "' (a digit that is not the account's): asked (" + r.k + ")"); }
// (5) a statement printing another account's whole number with a branch prefix: both accounts may be it, one question
{ const accs = [{acct: "", last4: "4455", bank: "Zeta Bank"}, {acct: "001122334455", last4: "4455", bank: "Omega Bank"}], leds = [L("Zeta Bank", ""), L("Omega Two", "001122334455")];
  const r = two(accs, 0, "1234001122334455", {a1: "Zeta Bank", a2: "Omega Two"}, leds);
  ok(r.k === "which:number" && r.fits === "a1,a2" && /fits more than one/.test(r.words), "(r12 5) '1234001122334455' tied to the last-4-only a1, a2 001122334455: asked, both offered (" + r.k + ", fits " + r.fits + ", " + r.words + ")");
  const r2 = two(accs, 1, "1234001122334455", {a1: "Zeta Bank", a2: "Omega Two"}, leds);
  ok(r2.k === "which:number", "(r12 5) the same tied to a2: asked (" + r2.k + ", " + r2.words + ")");
  ok(X.bankNoFits(A, X.bankStNo("0263001122334455")) === false && dec([A], "Zeta Bank", ZL, "0263001122334455").k === "which:number", "(r12 5) one account: a branch prefix is still never posted into it");
}
// (low 1) the statement's own account has no number: said so, never '··?'
{ const r = two([{acct: "", last4: "", bank: "Zeta Bank"}, O2], 0, "XXXXXXXX4455", {a1: "Zeta Bank", a2: "Omega Two"}, OL);
  ok(r.k === "which:number" && /fits Omega Bank ··4455; this bank account \(Zeta Bank\) has no number saved to compare\./.test(r.words) && !/··\?/.test(r.words), "(r12 low 1) the account has no number: said plainly (" + r.words + ")"); }
// (low 2) an 11-place mask whose 5th place is 0 is a number, not an IFSC
{ const n = X.bankStNo("XXXX0XX4455"); ok(!n.none && n.tail === "4455" && n.pat.length === 11 && X.bankStNo("ZETA0001234 XXXXXXXX4455").pat === "XXXXXXXX4455", "(r12 low 2) 'XXXX0XX4455' read as a mask, a real IFSC beside a number still left out (" + JSON.stringify(n) + ")"); }
// (low 4, not taken: run_basics_2's rule since review 8) ONE account known by its last 4, a mask showing one digit: asked,
// as every number with fewer than two digits FinCom can place
{ const r = dec([B], "Zeta Bank", [L("Zeta Bank", "")], "XXXXXXXXXXX5"); ok(r.k === "which:number", "(r12 low 4) one account, last 4 only, 'XXXXXXXXXXX5': asked, as before (" + r.k + ")"); }

// (review 13, lows 1, 2, 9) ONE label for an account in the words and the options (bankAccSay): no last 4 known, the
// number as stored, never '··?' nor its first digits as its last; two that would read the same told apart by the number
{ const accs = [{acct: "1122334455", last4: "4455", bank: "Zeta Bank"}, {acct: "1122XXXXXX", last4: "", bank: "Zeta Bank"}], leds = [L("Zeta Bank", "1122334455"), L("Omega Two", "")];
  const r = two(accs, 0, "1122XXXX", {a1: "Zeta Bank", a2: "Omega Two"}, leds);
  ok(r.k === "which:number" && /fits more than one of .*: Zeta Bank ··4455, Zeta Bank 1122XXXXXX\./.test(r.words) && !/··\?|··1122/.test(r.words), "(r13 low 1/9) a stored head mask with no last 4 said as stored, never '··?' (" + r.words + ")");
  ok(X.bankAccSay(accs[1], accs) === "Zeta Bank 1122XXXXXX" && X.bankAccSay(accs[0], accs) === "Zeta Bank ··4455", "(r13 low 9) the label the options use is the same (" + X.bankAccSay(accs[1], accs) + ")");
  const m = dec([{acct: "0011XXXXXX", last4: ""}], "Zeta Bank", [L("Zeta Bank", "")], "9911XXXXXX");
  ok(m.k === "which:number" && !/··\?/.test(m.words) && /\(starts 0011…\)/.test(m.words), "(r13 low 1) not this account: its first digits said, never '(··?)' (" + m.words + ")");
  const n = dec([{acct: "", last4: ""}], "Zeta Bank", [L("Zeta Bank", "")], "XXXX9911"), n2 = X.bankAccSay({acct: "", last4: "", bank: "Zeta Bank"});
  ok(!/··\?/.test(n.words) && n2 === "Zeta Bank (no number saved)", "(r13 low 1) an account with no number: never '··?' (" + n.words + " | " + n2 + ")"); }
{ const accs = [{acct: "", last4: "4455", bank: "Zeta Bank"}, {acct: "001122334455", last4: "4455", bank: "Zeta Bank"}, {acct: "XXXXXX994455", last4: "4455", bank: "Zeta Bank"}];
  const labels = accs.map(a => X.bankAccSay(a, accs));
  ok(new Set(labels).size === 3 && labels[1] === "Zeta Bank 001122334455" && labels[2] === "Zeta Bank XXXXXX994455", "(r13 low 2) three accounts of one bank with the same last 4: three different labels (" + labels.join(" | ") + ")");
  const r = two(accs.slice(0, 2), 0, "4X55", {a1: "Zeta Bank", a2: "Omega Two"}, OL);
  ok(r.k === "which:number" && /Zeta Bank ··4455, Zeta Bank 001122334455/.test(r.words), "(r13 low 2) in the words too (" + r.words + ")");
  ok(X.bankAccSay(accs[1], [accs[1], {acct: "", last4: "9955", bank: "Zeta Bank"}]) === "Zeta Bank ··4455", "(r13 low 2) no twin: the short label, as before"); }
// (review 13, low 10) the account's whole number printed with digits before it: said so, never 'is not this account's'
{ const r = dec([A], "Zeta Bank", ZL, "1234 0011 2233 4455");
  ok(r.k === "which:number" && /has extra digits before this bank account’s number \(··4455\)/.test(r.words) && !/is not this bank account/.test(r.words), "(r13 low 10) a branch prefix said as extra digits before (" + r.words + ")"); }
// (review 13, low 4) a mask of first digits only, against an account stored without its zeros: said against its first digits
{ const r = dec([D], "Zeta Bank", ZL, "0011XXXX");
  ok(r.k === "which:number" && /\(0011XXXX\) are not this bank account’s \(starts 1122…\)/.test(r.words), "(r13 low 4) first digits said against first digits (" + r.words + ")"); }

// (review 14, low) the statement prints this account's own number exactly: another account that is the same number with
// zeros in front ('prefix') does not make it a question; tied to that other account it is still asked
{ const accs = [{acct: "0611223344", last4: "3344", bank: "Zeta Bank"}, {acct: "0011223344", last4: "3344", bank: "Zeta Bank"}], leds = [L("Zeta Bank", "0611223344"), L("Omega Two", "0011223344")];
  const r = two(accs, 0, "0611223344", {a1: "Zeta Bank", a2: "Omega Two"}, leds), r2 = two(accs, 1, "0611223344", {a1: "Zeta Bank", a2: "Omega Two"}, leds);
  ok(r.k === "ready" && r.fits === "" && !r.words, "(r14 low) own number printed exactly, the other is it with zeros in front: not asked (" + r.k + ", fits " + r.fits + ", " + r.words + ")");
  ok(r2.k === "which:number" && r2.fits === "a1", "(r14 low) the same statement tied to the other account: still asked, a1 offered (" + r2.k + ", fits " + r2.fits + ")"); }
// (review 14, low) two accounts that still read the same (the same bank, the same last 4 only): told apart by their place
{ const c = co([{acct: "", last4: "4455", bank: "Kappa Bank"}, {acct: "", last4: "4455", bank: "Kappa Bank"}, {acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]), accs = c.bankAccounts;
  const labels = accs.map(a => X.bankAccSay(a, accs, c));
  ok(new Set(labels).size === 3 && labels[0] === "Kappa Bank ··4455 (account 1 in Bank settings)" && labels[1] === "Kappa Bank ··4455 (account 2 in Bank settings)" && labels[2] === "Zeta Bank ··4455", "(r14 low) twins told apart by their place, the others as before (" + labels.join(" | ") + ")");
  const m = co([{acct: "", last4: ""}, {acct: "", last4: ""}]);
  ok(X.bankAccSay(m.bankAccounts[1], m.bankAccounts, m) === "Zeta Bank (no number saved) (account 2 in Bank settings)", "(r14 low) two with no number told apart too (" + X.bankAccSay(m.bankAccounts[1], m.bankAccounts, m) + ")");
  const r = two(accs, 2, "XXXXXXXX4455", {a1: "Kappa Bank", a2: "Omega Two", a3: "Zeta Bank"}, [L("Zeta Bank", ""), L("Kappa Bank", ""), L("Omega Two", "")]);
  ok(/Kappa Bank ··4455 \(account 1 in Bank settings\), Kappa Bank ··4455 \(account 2 in Bank settings\)/.test(r.words), "(r14 low) in the question's words too (" + r.words + ")"); }
// (basics-2 fix round 1, high 1) a person's "This account" (st.acctOk) settles only WHICH ACCOUNT the statement is: the
// statement's printed number is still laid on the confirmed ledger's Tally number, and only the person's pick of that
// ledger for this statement (st.ledOk) lets a contradicting ledger number post
{ const mk = () => { const c = co([{acct: "", last4: "", bank: "Zeta Bank"}, {acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]);
    c.choices["bank:a1"] = {value: "Zeta Bank Cur", state: "confirmed"}; c.choices["bank:a2"] = {value: "Zeta Bank Main", state: "confirmed"}; return c; };
  const leds = [L("Zeta Bank Cur", "009988776655"), L("Zeta Bank Main", "001122334455")];
  const run = (raw, extra, ls) => { const c = mk(), st = Object.assign({acct: raw, bank: "Zeta Bank", acctId: "a1", acctOk: X.bankDigits(raw) || "none"}, extra || {}); return X.bankLedgerDecide(c, c.bankAccounts[0], null, ls || leds, st); };
  const a = run("XXXXXXXX4455");
  ok(a.kind !== "ready" && a.kind !== "auto" && a.mismatch === "Zeta Bank Cur", "(fix r1, high 1) 'This account' answered, the statement's 4455 against the confirmed ledger's 009988776655: asked about the ledger, never ready (" + a.kind + ", mismatch " + a.mismatch + ")");
  const b = run("XXXXXXXX4455", {ledOk: {name: "Zeta Bank Cur", no: "009988776655"}});
  ok(b.kind === "ready", "(fix r1, high 1) ... and the person's pick of that ledger for this statement posts (" + b.kind + ")");
  const c1 = run("XXXXXXXX6655");
  ok(c1.kind === "ready", "(fix r1, high 1) 'This account' answered, a statement that fits the confirmed ledger's number: no second question (" + c1.kind + ")");
  const d1 = run("XXXXXXXX4455", null, [L("Zeta Bank Cur", ""), L("Zeta Bank Main", "001122334455")]);
  ok(d1.kind === "ready", "(fix r1, high 1) 'This account' answered, the confirmed ledger has no number in Tally: posts as before (" + d1.kind + ")");
  { const c = co([{acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]); c.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"};
    const r = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", "001122334455")], {acct: "556677889900", bank: "Zeta Bank", acctId: "a1", acctOk: "556677889900"});
    // (fix round 1, high 1, strict) even when that ledger's number is the account's own: 'This account' never turns the
    // ledger check off; the ledger is asked (never auto-confirmed over the contradiction), and the person's pick of it posts
    ok(r.kind !== "ready" && r.kind !== "auto" && r.mismatch === "Zeta Bank", "(fix r1, high 1) 'This account' answered, the statement's 556677889900 against the confirmed ledger's 001122334455 (the account's own): the ledger is asked, never ready or auto (" + r.kind + ", mismatch " + r.mismatch + ")");
    const r2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", "001122334455")], {acct: "556677889900", bank: "Zeta Bank", acctId: "a1", acctOk: "556677889900", ledOk: {name: "Zeta Bank", no: "001122334455"}});
    ok(r2.kind === "ready", "(fix r1, high 1) ... and the person's pick of that ledger for this statement posts (" + r2.kind + ")"); }
  // (fix round 1, high 1) FinCom never confirms a ledger itself while the confirmed ledger's number contradicts the statement
  { const c = co([{acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]); c.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"};
    for (const raw of ["XXXXXXXX9900", "556677889900", "99XXXXXXXXXX"]){
      const r = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", "001122334455"), L("Zeta Other", "556677889900")], {acct: raw, bank: "Zeta Bank", acctId: "a1", acctOk: X.bankDigits(raw) || "none"});
      ok(r.kind !== "auto" && r.kind !== "ready", "(fix r1, high 1) 'This account' for '" + raw + "', the ledger's number contradicts it: never auto or ready (" + r.kind + " " + (r.pre || r.suggest || "") + ")"); } }
  const e1 = run("998877665544");
  ok(e1.kind !== "ready" && e1.mismatch === "Zeta Bank Cur", "(fix r1, high 1) 'This account' answered, a full number that is not the ledger's: asked about the ledger (" + e1.kind + ")"); }
// (fix round 1, high 1) nor does FinCom confirm a ledger itself, after "This account", whose number the printed one
// contradicts (the reviewers' 520k case 511825: 101323 against an account and a ledger ending 3022031032)
{ const c = co([{acct: "000323022031032", last4: "1032", bank: "Zeta Bank"}]);
  const r = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank OD", "323022031032")], {acct: "101323", bank: "Zeta Bank", acctId: "a1", acctOk: "101323"});
  ok(r.kind !== "auto" && r.kind !== "ready", "(fix r1, high 1) 'This account' for 101323, the one ledger's number 323022031032 contradicts it: never confirmed by FinCom (" + r.kind + " " + (r.pre || "") + ")");
  const r2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank OD", "323022031032")], {acct: "XXXXXXXX1032", bank: "Zeta Bank", acctId: "a1", acctOk: "1032"});
  ok(r2.kind === "auto" && r2.pre === "Zeta Bank OD", "(fix r1, high 1) control: 'This account' for XXXXXXXX1032, which fits the one ledger with the account's own number: confirmed as before (" + r2.kind + ")"); }
// (basics-2 fix round 1, high 2) FinCom confirms a ledger itself only when no other bank ledger may be the same account:
// another ledger's full number that ends with the printed number (or is its end), or a ledger name with another bank's
// word, is a suggestion for a person to confirm (as on staging), never posted into
{ const one = (acc, leds, raw) => { const c = co([acc]); return X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, {acct: raw, bank: "Zeta Bank", acctId: "a1"}); };
  const Z4 = {acct: "", last4: "4455", bank: "Zeta Bank"};
  const r1 = one(Z4, [L("Omega Bank Cur", "22334455"), L("Zeta Bank 4455", "001122334455")], "22334455");
  ok(r1.kind !== "auto" && r1.kind !== "ready", "(fix r1, high 2) printed 22334455, 'Omega Bank Cur' is 22334455 and 'Zeta Bank 4455' is 001122334455: never auto (" + r1.kind + " " + (r1.pre || r1.suggest || "") + ")");
  const r2 = one(Z4, [L("Zeta Bank Cur", "22334455"), L("Zeta Bank 4455", "001122334455")], "22334455");
  ok(r2.kind === "suggest", "(fix r1, high 2) the same with both ledgers of Zeta Bank: a suggestion, never auto (" + r2.kind + ")");
  const r3 = one(Z4, [L("Omega Bank Cur", "22334455"), L("Zeta Bank 4455", "")], "22334455");
  ok(r3.kind !== "auto" && r3.kind !== "ready", "(fix r1, high 2) the one ledger with the number carries another bank's name (Omega for a Zeta account): never auto (" + r3.kind + ")");
  const r4 = one(A, [L("Zeta Bank", "001122334455"), L("Zeta Old", "334455")], "001122334455");
  ok(r4.kind === "suggest", "(fix r1, high 2) another ledger's full number is the end of the printed one: a suggestion (" + r4.kind + ")");
  const r5 = one(A, [L("Zeta Bank", "001122334455"), L("Zeta Two", "XXXXXXXX4455")], "001122334455");
  ok(r5.kind === "suggest", "(fix r1, high 2) another ledger's masked number fits the printed one: a suggestion (" + r5.kind + ")");
  const r6 = one(A, [L("Zeta Bank", "001122334455"), L("Zeta Two", "009988776655"), L("Omega Bank", "556677889900")], "001122334455");
  ok(r6.kind === "auto" && r6.pre === "Zeta Bank", "(fix r1, high 2) control: the other ledgers' numbers do not fit: FinCom confirms Zeta Bank (" + r6.kind + " " + (r6.pre || "") + ")");
  const r8 = one(A, [L("Omega Bank OD", "001122334455")], "001122334455");
  ok(r8.kind === "auto" && r8.pre === "Omega Bank OD", "(fix r1, high 2) control, no needless question: the account keeps its full number, the statement prints it and the one ledger has it (whatever its name): FinCom confirms it (" + r8.kind + ")");
  const r7 = one(A, [L("Zeta Bank", "001122334455"), L("Zeta Two", "1122334455")], "001122334455");
  ok(r7.kind !== "auto", "(fix r1, high 2) control: two ledgers with the same number, zeros aside: never auto (" + r7.kind + ")"); }
// (basics-2 fix round 2, check round 1: decision high 1, regression high 6) after 'This account', a confirmed ledger whose
// Tally number IS the account's own (zeros aside) that the statement contradicts: the words never say the number is "not
// this account's"; only that it is not this statement's
{ for (const lno of ["001122334455", "1122334455"]){
    const c = co([{acct: "001122334455", last4: "4455", bank: "Zeta Bank"}, {acct: "009988776655", last4: "6655", bank: "Zeta Bank"}]);
    c.choices["bank:a1"] = {value: "Zeta Bank Main", state: "confirmed"};
    const leds = [L("Zeta Bank Main", lno)], st = {acct: "556677889900", bank: "Zeta Bank", acctId: "a1", acctOk: "556677889900"};
    const was = X.Ledgers; X.Ledgers = {chain: () => [], list: () => leds, st: {}}; let w; try { w = X.bankStmtWhy(c, c.bankAccounts[0], st); } finally { X.Ledgers = was; }
    ok(!/this account’s or/.test(w) && /9900/.test(w) && /Zeta Bank Main/.test(w) && /statement/.test(w) && /choose the ledger/.test(w), "(fix r2, high 1/6) ledger " + lno + " is the account's own: the words say only that it is not this statement's number (" + w + ")"); }
  // control: a ledger number that is not the account's keeps both reasons
  const c = co([{acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]); c.choices["bank:a1"] = {value: "Zeta Bank Main", state: "confirmed"};
  const leds = [L("Zeta Bank Main", "007788990011")], st = {acct: "556677889900", bank: "Zeta Bank", acctId: "a1", acctOk: "556677889900"};
  const was = X.Ledgers; X.Ledgers = {chain: () => [], list: () => leds, st: {}}; let w; try { w = X.bankStmtWhy(c, c.bankAccounts[0], st); } finally { X.Ledgers = was; }
  ok(/this account’s or this statement’s/.test(w), "(fix r2, high 1/6) control: a ledger number that is neither: both said (" + w + ")"); }
// (fix round 2: decision medium 2, outcomes-lock medium 4 and 5) after 'This account', FinCom never suggests the ledger the
// question names as not carrying the statement's number, nor any ledger whose full number the printed number contradicts
{ const mk = (conf) => { const c = co([{acct: "", last4: "", bank: "Zeta Bank"}, {acct: "001122334455", last4: "4455", bank: "Zeta Bank"}]);
    if (conf) c.choices["bank:a1"] = {value: "Zeta Bank Cur", state: "confirmed"}; c.choices["bank:a2"] = {value: "Zeta Bank Main", state: "confirmed"}; return c; };
  const leds = [L("Zeta Bank Cur", "009988776655"), L("Zeta Bank Main", "001122334455")];
  const a = (() => { const c = mk(true); return X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, {acct: "XXXXXXXX4455", bank: "Zeta Bank", acctId: "a1", acctOk: "4455"}); })();
  ok(a.mismatch === "Zeta Bank Cur" && a.suggest !== "Zeta Bank Cur", "(fix r2, medium 2/4) the ledger question after 'This account' never suggests the ledger it names as not matching (" + a.kind + ", suggest " + a.suggest + ")");
  const b = (() => { const c = mk(false); return X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, {acct: "XXXXXXXX4455", bank: "Zeta Bank", acctId: "a1", acctOk: "4455"}); })();
  ok(b.suggest !== "Zeta Bank Cur" && b.pre !== "Zeta Bank Cur", "(fix r2, medium 5) no ledger confirmed yet: never suggests the ledger whose number the statement contradicts (" + b.kind + ", suggest " + b.suggest + ")");
  // a sweep: after 'This account', no suggestion whose full number the printed one contradicts, and never the named mismatch
  let bad = 0, n = 0; const nos = ["009988776655", "001122334455", "1122334455", "556677889900", "XXXXXXXX4455", "4455", ""], raws = ["XXXXXXXX4455", "001122334455", "556677889900", "XXXXXXXX9900", "22334455"];
  for (const n1 of nos) for (const n2 of nos) for (const raw of raws) for (const conf of [true, false]) for (const own of ["", "001122334455"]){
    const c = co([{acct: own, last4: own ? "4455" : "", bank: "Zeta Bank"}, {acct: "009988776611", last4: "6611", bank: "Zeta Bank"}]);
    if (conf) c.choices["bank:a1"] = {value: "Zeta Bank Cur", state: "confirmed"};
    const ls = [L("Zeta Bank Cur", n1), L("Zeta Bank Two", n2)], d = X.bankLedgerDecide(c, c.bankAccounts[0], null, ls, {acct: raw, bank: "Zeta Bank", acctId: "a1", acctOk: X.bankDigits(raw)});
    n++; const s = d.suggest && ls.find(l => l.name === d.suggest), sf = s && X.bankStNo(s.acNo).full;
    if (d.suggest && (d.suggest === d.mismatch || (sf && X.bankNoNot(X.bankNoCmp({acct: sf}, X.bankStNo(raw)))))){ if (bad++ < 3) console.log("    case " + JSON.stringify({n1, n2, raw, conf, own, d})); } }
  ok(bad === 0, "(fix r2, medium 2/4/5) sweep after 'This account': " + n + " cases, " + bad + " suggest a contradicted ledger"); }
// (fix round 2: decision medium 3, regression medium 7) when another bank's ledger keeps FinCom from confirming, it is never
// the suggestion: 'Omega Bank Cur' is not offered for a Zeta account
{ const c = co([{acct: "", last4: "4455", bank: "Zeta Bank"}]);
  const r = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Omega Bank Cur", "22334455"), L("Zeta Bank 4455", "001122334455")], {acct: "22334455", bank: "Zeta Bank", acctId: "a1"});
  ok(r.kind !== "auto" && r.kind !== "ready" && r.suggest !== "Omega Bank Cur", "(fix r2, medium 3/7) printed 22334455: never 'Omega Bank Cur' suggested for a Zeta account (" + r.kind + ", suggest " + r.suggest + ")");
  const r2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Omega Bank Cur", "22334455"), L("Zeta Bank 4455", "")], {acct: "22334455", bank: "Zeta Bank", acctId: "a1"});
  ok(r2.suggest !== "Omega Bank Cur", "(fix r2, medium 3/7) the only ledger with the number named for another bank: not suggested (" + r2.kind + ", suggest " + r2.suggest + ")"); }
// (basics-2 fix round 3, check round 1) THE WORDS of a ledger whose number does not fit say the true cause: "not this
// bank account's number" only when the ledger's number differs from what FinCom keeps of the account (its full number,
// else its last 4); "not this statement's number" only when the printed number contradicts the ledger's (stNot)
{ const why = (acc, lno, raw, okd, lname) => { const c = co([acc]); lname = lname || "Zeta Bank Main"; c.choices["bank:a1"] = {value: lname, state: "confirmed"};
    const leds = [L(lname, lno)], st = Object.assign({acct: raw, bank: "Zeta Bank", acctId: "a1"}, okd ? {acctOk: X.bankDigits(raw) || "none"} : {});
    const was = X.Ledgers; X.Ledgers = {chain: () => [], list: () => leds, st: {}}; let w, d, q; try { w = X.bankStmtWhy(c, c.bankAccounts[0], st); d = X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, st); q = d.mismatch && typeof X.bankLedWhy === "function" ? X.bankLedWhy(c.bankAccounts[0], raw, d, true) : ""; } finally { X.Ledgers = was; }
    return {w, d, q}; };
  const F = {acct: "001122334455", last4: "4455", bank: "Zeta Bank"}, B4 = {acct: "", last4: "4455", bank: "Zeta Bank"};
  // (decision high 1, regression medium 9) the ledger's number fits all that is kept of the account: only the statement is not it
  for (const [t, acc, lno, raw, okd] of [["case 13: account by its last 4 (4455), ledger 001122334455, statement 556677889900 after 'This account'", B4, "001122334455", "556677889900", true],
      ["case 14: the same, statement 001122354455, no 'This account'", B4, "001122334455", "001122354455", false], ["C7: account by its last 4, statement 9911XXXX4455", B4, "001122334455", "9911XXXX4455", false],
      ["C4: account 001122334455, ledger XXXXXXXX4455, statement 556677889900 after 'This account'", F, "XXXXXXXX4455", "556677889900", true]]){
    const r = why(acc, lno, raw, okd);
    ok(r.d.mismatch && r.d.stNot === true && r.d.acctNot === false && !/this account’s|this bank account’s number/.test(r.w) && /statement’s (account )?number \(.*\) is not the number of Zeta Bank Main/.test(r.w) && /choose the ledger\. Nothing was posted\./.test(r.w),
      "(fix r3, high 1/9) " + t + ": a line's Post says only that the statement's number is not the ledger's (" + r.w + ")");
    ok(/^This statement’s account number \(.*\) is not the number of Zeta Bank Main, this bank account’s Tally ledger\.$/.test(r.q), "(fix r3, high 1/9) ... and the question says the same (" + r.q + ")"); }
  // (decision high 2, outcomes-lock high 5, regression high 7) the statement fits the ledger's number: the cause is the account's number
  for (const [t, acc, lno, raw, okd, want] of [["N1/C1: account 001122334455, ledger 009988776655, statement 009988776655 after 'This account'", F, "009988776655", "009988776655", true, "(··6655) is not this bank account’s number (··4455)"],
      ["N3: account by its last 4, the same ledger and statement", B4, "009988776655", "009988776655", true, "(··6655) is not this bank account’s number (··4455)"],
      ["N2: account 001122334455, ledger 009988774455, statement XXXXXXXX4455", F, "009988774455", "XXXXXXXX4455", false, "(009988774455) is not this bank account’s number (001122334455)"],
      ["case 15: ledger 001122354455 (one digit off the account), statement XXXXXXXX4455", F, "001122354455", "XXXXXXXX4455", false, "(001122354455) is not this bank account’s number (001122334455)"],
      ["C2: ledger 991122334455, statement XXXXXXXX4455", F, "991122334455", "XXXXXXXX4455", false, "(991122334455) is not this bank account’s number (001122334455)"],
      ["a ledger kept by its last 4 (9911), account ··4455, statement XXXX9911", B4, "9911", "XXXX9911", true, "(··9911) is not this bank account’s number (··4455)"]]){
    const r = why(acc, lno, raw, okd), say = "The number of Zeta Bank Main in Tally " + want + ".";
    ok(r.d.mismatch === "Zeta Bank Main" && r.d.kind !== "ready" && r.d.kind !== "auto" && r.d.stNot === false && r.d.acctNot === true, "(fix r3, high 2/5/7) " + t + ": still asked, and the decision says the statement fits the ledger (" + r.d.kind + ", stNot " + r.d.stNot + ", acctNot " + r.d.acctNot + ")");
    ok(r.w === say + " Press Post to Tally to choose the ledger. Nothing was posted." && !/statement/.test(r.w), "(fix r3, high 2/5/7) " + t + ": a line's Post says the true cause, never the statement (" + r.w + ")");
    ok(r.q === say, "(fix r3, high 2/5/7) ... and the question too (" + r.q + ")"); }
  // both: the ledger's number is neither the account's nor the statement's
  { const r = why(F, "007788990011", "556677889900", true);
    ok(r.d.stNot === true && r.d.acctNot === true && /is not this account’s or this statement’s \(··9900\)/.test(r.w) && /^This statement’s account number \(··9900\) is not the number of Zeta Bank Main/.test(r.q), "(fix r3) control, neither: both said by a line's Post, the question names the statement (" + r.w + " | " + r.q + ")"); }
  // a sweep: the words blame the account only when the ledger's number is not what is kept of it, the statement only when
  // the printed number contradicts the ledger's number
  let bad = 0, n = 0, mm = 0;
  for (const acc of [F, B4, {acct: "", last4: "", bank: "Zeta Bank"}, {acct: "XXXXXXXX4455", last4: "4455", bank: "Zeta Bank"}]) for (const lno of ["001122334455", "1122334455", "009988776655", "009988774455", "001122354455", "4455", "9911", "XXXXXXXX4455", "XXXXXXXX9911"])
    for (const raw of ["001122334455", "009988776655", "556677889900", "XXXXXXXX4455", "XXXXXXXX9911", "9911XXXX4455", "4455", "6655", "001122354455"]) for (const okd of [true, false]){
      const r = why(acc, lno, raw, okd); n++; if (!r.d.mismatch) continue; mm++;
      const lf = X.bankStNo(lno).full, af = X.bankStNo(acc.acct).full, a4 = X.bankDigits(acc.last4 || acc.acct).slice(-4), l4 = X.bankDigits(lno).slice(-4);
      const accDiff = lf && af ? X.bankNo0(lf) !== X.bankNo0(af) : a4.length === 4 && l4.length === 4 && l4 !== a4, stDiff = X.bankNoNot(X.bankNoCmp({acct: lno}, X.bankStNo(raw))) && !(lf && af && X.bankNo0(lf) === X.bankNo0(af) && !X.bankNoNot(X.bankNoCmp({acct: af}, X.bankStNo(raw))));
      const sayAcc = /this account’s|this bank account’s number/, sayAccW = sayAcc.test(r.w), sayAccQ = sayAcc.test(r.q), saySt = /statement/.test(r.w), sayStQ = /statement/.test(r.q);
      if (sayAccW !== accDiff || saySt !== stDiff || sayStQ !== stDiff || (sayAccQ && !accDiff) || !r.q || (!accDiff && !stDiff)){ if (bad++ < 4) console.log("    case " + JSON.stringify({acc, lno, raw, okd, accDiff, stDiff, w: r.w, q: r.q})); } }
  ok(bad === 0 && mm > 50, "(fix r3) sweep of the words: " + n + " cases, " + mm + " with a ledger number that does not fit, " + bad + " blame the account or the statement falsely"); }
// (fix round 3: decision medium 4, outcomes-lock medium 6, regression medium 8) FinCom never suggests a ledger whose number
// in Tally, full, short or masked, the statement's printed number contradicts; (regression medium 10) the decision lists
// those ledgers (not) so the question can say so beside each and the person's pick is their say for this statement
{ const dec1 = (accs, conf, leds, raw, okd) => { const c = co(accs); if (conf) c.choices["bank:a1"] = {value: conf, state: "confirmed"}; return X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, Object.assign({acct: raw, bank: "Zeta Bank", acctId: "a1"}, okd ? {acctOk: X.bankDigits(raw) || "none"} : {})); };
  const r16 = dec1([{acct: "", last4: "4455"}], "Zeta Bank", [L("Zeta Bank", "5697714455"), L("Zeta Bank 4455", "4455")], "556677889900", true);
  ok(r16.mismatch === "Zeta Bank" && !r16.suggest, "(fix r3, medium 4) case 16: 'Zeta Bank 4455' (Tally number 4455) is not suggested for a ··9900 statement (" + r16.kind + ", suggest " + r16.suggest + ")");
  const r17 = dec1([{acct: "", last4: ""}], "", [L("Zeta Bank", "4455")], "XXXXXXXX9900", false);
  ok(r17.kind === "ask" && !r17.suggest && (r17.not || []).includes("Zeta Bank"), "(fix r3, medium 4) case 17: the one ledger numbered 4455 is not suggested for XXXXXXXX9900, and is listed as not this statement's (" + r17.kind + ", suggest " + r17.suggest + ", not " + r17.not + ")");
  const m1 = dec1([{acct: "", last4: ""}], "Zeta Bank Cur", [L("Zeta Bank Cur", "009988776655"), L("Zeta Bank Two", "9911")], "XXXXXXXX4455", true);
  ok(m1.mismatch === "Zeta Bank Cur" && !m1.suggest, "(fix r3, medium 6) M1: 'Zeta Bank Two' (9911) is not suggested for XXXXXXXX4455 (" + m1.kind + ", suggest " + m1.suggest + ")");
  const m2 = dec1([{acct: "", last4: ""}], "", [L("Zeta Bank Cur", "009988776655"), L("Zeta Bank Two", "XXXXXXXX9911")], "XXXXXXXX4455", true);
  ok(!m2.suggest, "(fix r3, medium 6) M2: no ledger confirmed, 'Zeta Bank Two' (XXXXXXXX9911) is not suggested (" + m2.kind + ", suggest " + m2.suggest + ")");
  const c8 = dec1([{acct: "", last4: ""}], "Zeta Bank OD", [L("Zeta Bank OD", "1585"), L("Zeta Bank Cur", "1585")], "891601785", false);
  ok(c8.mismatch === "Zeta Bank OD" && !c8.suggest && ["Zeta Bank OD", "Zeta Bank Cur"].every(x => (c8.not || []).includes(x)), "(fix r3, medium 8) C8: neither 1585 ledger is suggested for 891601785 (" + c8.kind + ", suggest " + c8.suggest + ", not " + c8.not + ")");
  const c10 = dec1([{acct: "0007867655088", last4: "5088"}], "", [L("Zeta Bank Cur", "0007867655088"), L("Zeta Bank 5088", "XXXX5088")], "556677889900", true);
  ok(!c10.suggest, "(fix r3, medium 8) C10: 'Zeta Bank 5088' (XXXX5088) is not suggested for 556677889900 (" + c10.kind + ", suggest " + c10.suggest + ")");
  const c3 = dec1([{acct: "001122334455", last4: "4455"}], "", [L("Zeta Bank", "001122334455"), L("Zeta Other", "")], "556677889900", true);
  ok(c3.kind !== "auto" && c3.kind !== "ready" && c3.suggest !== "Zeta Bank" && JSON.stringify(c3.not) === JSON.stringify(["Zeta Bank"]), "(fix r3, medium 10) C3: the account's own ledger is listed as not carrying this statement's number, the ledger with no number is not (" + c3.kind + ", not " + JSON.stringify(c3.not) + ")");
  let bad = 0, n = 0; const nos = ["009988776655", "001122334455", "556677889900", "XXXXXXXX4455", "XXXXXXXX9911", "4455", "9911", "1585", ""], raws = ["XXXXXXXX4455", "001122334455", "556677889900", "XXXXXXXX9900", "22334455", "891601785", "9911"];
  for (const n1 of nos) for (const n2 of nos) for (const raw of raws) for (const conf of [true, false]) for (const okd of [true, false]) for (const own of [{acct: "", last4: ""}, {acct: "", last4: "4455"}, {acct: "001122334455", last4: "4455"}]){
    const ls = [L("Zeta Bank Cur", n1), L("Zeta Bank Two", n2)], d = dec1([own, {acct: "009988776611", last4: "6611"}], conf ? "Zeta Bank Cur" : "", ls, raw, okd);
    n++; const s = d.suggest && ls.find(l => l.name === d.suggest), aF = X.bankStNo(own.acct).full, sF = s && X.bankStNo(s.acNo).full;
    if (s && /\d/.test(s.acNo) && X.bankNoNot(X.bankNoCmp({acct: s.acNo}, X.bankStNo(raw))) && !(aF && sF && X.bankNo0(aF) === X.bankNo0(sF) && !X.bankNoNot(X.bankNoCmp({acct: aF}, X.bankStNo(raw))))){ if (bad++ < 3) console.log("    case " + JSON.stringify({n1, n2, raw, conf, okd, own, kind: d.kind, suggest: d.suggest})); } }
  ok(bad === 0, "(fix r3, medium 4/6/8) sweep: " + n + " cases, " + bad + " suggest a ledger whose Tally number the printed number contradicts");
  // ... and FinCom's suggestion, once taken, is never the ledger the next question names as not matching (no back-and-forth)
  let pp = 0, sg = 0; const nos2 = nos.concat(["55454555554", "XXXX5554"]);
  for (const n1 of nos2) for (const n2 of nos2) for (const raw of raws.concat(["••••••••••••", "XXXX.XXXX.44XX"])) for (const conf of ["", "Zeta Bank Cur"]) for (const okd of [true, false]) for (const own of [{acct: "", last4: ""}, {acct: "", last4: "4455"}, {acct: "001122334455", last4: "4455"}]){
    const ls = [L("Zeta Bank Cur", n1), L("Zeta Bank Two", n2)], accs = [own, {acct: "009988776611", last4: "6611"}], st = Object.assign({acct: raw, bank: "Zeta Bank", acctId: "a1"}, okd ? {acctOk: X.bankDigits(raw) || "none"} : {});
    const c = co(accs); if (conf) c.choices["bank:a1"] = {value: conf, state: "confirmed"};
    const d = X.bankLedgerDecide(c, c.bankAccounts[0], null, ls, st); if (!d.suggest) continue; sg++;
    c.choices["bank:a1"] = {value: d.suggest, state: "confirmed"};
    const d2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, ls, st);
    if (d2.mismatch === d.suggest){ if (pp++ < 3) console.log("    case " + JSON.stringify({n1, n2, raw, conf, okd, own, suggest: d.suggest, d2: d2.kind})); } }
  ok(pp === 0 && sg > 100, "(fix r3, medium 8) sweep: " + sg + " suggestions taken, " + pp + " are at once named as not matching"); }
// (fix round 3, decision high 3) a mask with as many places as the number kept is laid on it place by place: a first
// digit it shows that is not the number's at that place is asked; the number with only SOME of its leading zeros dropped
// is never a form of it (all of them dropped still is: review 11)
{ const Z = {acct: "0011223344", last4: "3344", bank: "Zeta Bank"};
  ok(X.bankNoFits(Z, X.bankStNo("01XXXXXX44")) === false, "(fix r3, high 3) case 18: '01XXXXXX44' is not 0011223344 (place 2 shows 1, the account has 0)");
  ok(X.bankNoFits(Z, X.bankStNo("0011XXXX44")) === true && X.bankNoFits(Z, X.bankStNo("00XXXXXX44")) === true && X.bankNoFits(Z, X.bankStNo("11XXXXXX44")) === true && X.bankNoFits(A, X.bankStNo("1122XXXX4455")) === true && X.bankNoFits(A, X.bankStNo("1XXXXXXX4455")) === true,
    "(fix r3, high 3) controls: '0011XXXX44', '00XXXXXX44' fit; the number printed without its zeros ('11XXXXXX44', '1122XXXX4455') still fits (review 11)");
  ok(X.bankNoFits({acct: "000123456789"}, X.bankStNo("01XXXXXXX789")) === false && X.bankNoFits({acct: "000123456789"}, X.bankStNo("00XXXXXXX789")) === true, "(fix r3, high 3) '01XXXXXXX789' is not 000123456789 at its place");
  const c = co([Z]); c.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"};
  const d18 = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", "0011223344")], {acct: "01XXXXXX44", bank: "Zeta Bank", acctId: "a1"});
  ok(d18.kind === "which", "(fix r3, high 3) case 18: asked which account, never posted (" + d18.kind + ")");
  const c2 = co([{acct: "", last4: "3344", bank: "Zeta Bank"}]); c2.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"};
  const d20 = X.bankLedgerDecide(c2, c2.bankAccounts[0], null, [L("Zeta Bank", "0011223344")], {acct: "01XXXXXX44", bank: "Zeta Bank", acctId: "a1"});
  ok(d20.kind !== "ready" && d20.kind !== "auto" && d20.mismatch === "Zeta Bank", "(fix r3, high 3) case 20: account by its last 4, the ledger 0011223344: the ledger is asked, never posted (" + d20.kind + ")"); }
// (fix round 3, outcomes-lock low 4) the one ledger carrying the account's and the statement's exact full number is named
// for another bank while another ledger may be the account too: FinCom never switches its suggestion to that other one
{ const c = co([A]);
  const r = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Omega Bank OD", "001122334455"), L("Zeta Bank Two", "XXXXXXXX4455")], {acct: "001122334455", bank: "Zeta Bank", acctId: "a1"});
  ok(r.kind === "ask" && !r.suggest && !r.pre, "(fix r3, low 4) asked with no suggestion, never 'Zeta Bank Two' in place of the ledger with the exact number (" + r.kind + ", suggest " + r.suggest + ")"); }
// (fix round 4, check round 2) an account kept as a mask that does not END in 4 known digits (a head-only mask, or a mask
// kept with the last 4 digits of its digit run, as an upload makes it): its confirmed ledger whose number fits all the
// account shows is posted into as on staging, never asked about with "not this bank account's number"; the words never
// show an empty or shorter-than-4 number; the right ledger is still the suggestion when none is confirmed
{ const dec = (acc, led, raw, conf) => { const c = co([acc]); if (conf) c.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"}; return X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", led)], {acct: raw, bank: "Zeta Bank", acctId: "a1"}); };
  for (const [tag, acc, led, raw] of [["HM1", {acct: "0011XXXXXXXX", last4: ""}, "001122334455", "001122334455"], ["HM2", {acct: "0011XXXXXXXX", last4: ""}, "001122334455", "0011XXXXXXXX"],
    ["K1", {acct: "1122XXXXXX44", last4: "2244"}, "112233445544", "1122XXXXXX44"], ["K1b", {acct: "1122XXXXXXXX", last4: ""}, "112233445566", "112233445566"]]){
    const d = dec(acc, led, raw, true);
    ok(d.kind === "ready" && !d.mismatch, "(fix r4, M1) " + tag + ": account " + acc.acct + "/" + acc.last4 + ", ledger " + led + ", statement " + raw + ": ready, no ledger question (" + d.kind + (d.mismatch ? ", mismatch, acctNot " + d.acctNot : "") + ")"); }
  const g = dec({acct: "0011XXXXXXXX", last4: ""}, "001122334455", "0011XXXXXXXX", false);
  ok(g.suggest === "Zeta Bank", "(fix r4, M1) nothing confirmed, a head-only mask: the ledger whose number fits it is the suggestion (" + g.kind + ", " + g.suggest + ")");
  ok(typeof X.bankEnd4 === "function" && X.bankEnd4({acct: "0011XXXXXXXX", last4: ""}) === "" && X.bankEnd4({acct: "1122XXXXXX44", last4: "2244"}) === "" && X.bankEnd4({acct: "XXXXXXXX4455", last4: ""}) === "4455" && X.bankEnd4({acct: "", last4: "4455"}) === "4455"
    && X.bankEnd4({acct: "001122334455", last4: "4455"}) === "4455" && X.bankEnd4({acct: "1122XXXXXXXX", last4: "4455"}) === "4455" && X.bankEnd4({acct: "", last4: ""}) === "", "(fix r4, M1) an account's last 4 only from digits known to be its end");
  // the block stays where the end IS known: a last 4, a mask's last 4, a full number
  for (const acc of [{acct: "", last4: "4455"}, {acct: "XXXXXXXX4455", last4: "4455"}, {acct: "0011XXXXXXXX", last4: "4455"}, {acct: "001122334455", last4: "4455"}]){
    const d = dec(acc, "009988776655", "XXXXXXXX6655", true);
    ok(d.kind !== "ready" && d.kind !== "auto" && (d.kind === "which" || d.mismatch === "Zeta Bank"), "(fix r4, M1) control: account " + acc.acct + "/" + acc.last4 + " against a ledger ending 6655 is still asked (" + d.kind + ")"); }
  if (typeof X.bankLedWhy === "function") for (const acc of [{acct: "0011XXXXXXXX", last4: ""}, {acct: "1122XXXXXX44", last4: "2244"}, {acct: "", last4: ""}, {acct: "XXXXXXXXXX55", last4: ""}]) for (const q of [true, false]){
    const w = X.bankLedWhy(acc, "001122334455", {mismatch: "Zeta Bank", ledNo: "009988776655", acctNot: true, stNot: false}, q);
    ok(!/\(··\d{0,3}\)/.test(w) && !/\(\)/.test(w) && !/··(0011|1122|2244)/.test(w) && w === "The number of Zeta Bank in Tally (··6655) is not this bank account’s number" + (acc.acct ? " (" + acc.acct + ")" : "") + ".", "(fix r4, M1; r5) the words never show an empty or short number, nor a mask's first digits as its last: the account is named by its mask as kept (" + w + ")"); }
  ok(X.bankLedWhy({acct: "", last4: "4455"}, "001122334455", {mismatch: "Zeta Bank", ledNo: "009988776655", acctNot: true, stNot: false}, true) === "The number of Zeta Bank in Tally (··6655) is not this bank account’s number (··4455).", "(fix r4, M1) control: a known last 4 is said as before"); }
// (fix round 5) ... but the digits such a mask DOES show are still checked by the rule: a ledger whose full number
// contradicts them is never suggested and, confirmed, is asked about (the account named by its kept mask); a fitting one
// is ready as before (the cases above)
{ const dec = (acc, leds, raw, conf) => { const c = co([acc]); if (conf) c.choices["bank:a1"] = {value: conf, state: "confirmed"}; const d = X.bankLedgerDecide(c, c.bankAccounts[0], null, leds, {acct: raw, bank: "Zeta Bank", acctId: "a1"}); d.w = d.mismatch ? X.bankLedWhy(c.bankAccounts[0], raw, d, true) : ""; return d; };
  const AH = {acct: "0011XXXXXX55", last4: ""}, AH2 = {acct: "00112233XXXX", last4: "2233"}, Z9 = L("Zeta Bank", "998877664455"), ZO = L("Zeta Bank OD", "001122334455");
  const s1 = dec(AH, [Z9], "4455"), s2 = dec(AH, [Z9, ZO], "XX4455"), s3 = dec(AH2, [L("Zeta Bank", "001199887766")], "0011XXXXXXXX");
  ok(s1.kind === "ask" && !s1.suggest && !s1.pre, "(fix r5) S1: kept 0011XXXXXX55, the only ledger 998877664455: asked, not suggested (" + s1.kind + ", " + s1.suggest + ")");
  ok(s2.suggest !== "Zeta Bank" && s2.pre !== "Zeta Bank", "(fix r5) S2: 998877664455 is not the suggestion beside 001122334455 (" + s2.kind + ", " + s2.suggest + ")");
  ok(s3.kind === "ask" && !s3.suggest && !s3.pre, "(fix r5) S3: kept 00112233XXXX/2233, the only ledger 001199887766: asked, not suggested (" + s3.kind + ", " + s3.suggest + ")");
  const p1 = dec(AH, [Z9, ZO], "XXXXXXXX4455", "Zeta Bank"), p2 = dec(AH2, [L("Zeta Bank", "001199887766"), ZO], "0011XXXXXXXX", "Zeta Bank");
  ok(p1.mismatch === "Zeta Bank" && p1.acctNot && p1.w === "The number of Zeta Bank in Tally (··4455) is not this bank account’s number (0011XXXXXX55).", "(fix r5) P1: confirmed 998877664455 on 0011XXXXXX55: asked, the account named by its mask (" + p1.kind + " | " + p1.w + ")");
  ok(p2.mismatch === "Zeta Bank" && p2.acctNot && /is not this bank account’s number \(00112233XXXX\)\.$/.test(p2.w), "(fix r5) P2: confirmed 001199887766 on 00112233XXXX: asked (" + p2.kind + " | " + p2.w + ")");
  ok(dec(AH, [ZO], "XXXXXXXX4455", "Zeta Bank OD").kind === "ready" && dec(AH2, [ZO], "0011XXXXXXXX", "Zeta Bank OD").kind === "ready", "(fix r5) control: the fitting ledger 001122334455 confirmed on either mask is ready"); }
// (fix round 6, M5) a kept last 4 that is only the last digits of a mask's own digit run ('00112233XXXX' / '2233', as an
// upload keeps it) is not the account's end anywhere: a statement printed in full that fits the mask is this account
// (ready, as on staging), and the account is named by its mask, never by its first digits as "··2233"
{ const dec = (acc, raw, led) => { const c = co([acc]); c.choices["bank:a1"] = {value: "Zeta Bank", state: "confirmed"}; const st = {acct: raw, bank: "Zeta Bank", acctId: "a1"}; const was = X.Ledgers; X.Ledgers = {chain: () => [], list: () => [L("Zeta Bank", led)], st: {}};
    try { const d = X.bankLedgerDecide(c, c.bankAccounts[0], null, [L("Zeta Bank", led)], st); d.w = X.bankStmtWhy(c, c.bankAccounts[0], st); return d; } finally { X.Ledgers = was; } };
  const KN = {acct: "00112233XXXX", last4: "2233"}, K1 = {acct: "1122XXXXXX44", last4: "2244"};
  for (const [acc, raw, led] of [[KN, "001122334455", ""], [KN, "0011 2233 4455", ""], [KN, "001122334455", "001122334455"], [K1, "112233445544", ""], [K1, "112233445544", "112233445544"], [K1, "1122XXXXXX44", ""]]){
    const d = dec(acc, raw, led); ok(d.kind === "ready", "(fix r6, M5) K1n: account " + acc.acct + "/" + acc.last4 + ", statement " + raw + ", ledger '" + led + "': ready (" + d.kind + " " + (d.why || "") + " | " + d.w + ")"); }
  ok(X.bankNoFits(KN, X.bankStNo("001122334455")) === true && X.bankNoFits(KN, X.bankStNo("001199334455")) === false && X.bankNoFits(K1, X.bankStNo("112233445544")) === true && X.bankNoFits(K1, X.bankStNo("112233445599")) === false, "(fix r6, M5) the rule: the mask's own digits decide, the kept digit run is not laid on its end");
  ok(X.bankAccNo(KN) === "00112233XXXX" && X.bankAccNo(K1) === "1122XXXXXX44" && X.bankAccNo({acct: "0011XXXXXXXX", last4: ""}) === "0011XXXXXXXX" && X.bankAccNo({acct: "XXXXXXXX4455", last4: "4455"}) === "··4455" && X.bankAccNo({acct: "", last4: "4455"}) === "··4455" && X.bankAccNo({acct: "001122334455", last4: "4455"}) === "··4455" && X.bankAccNo({acct: "0011XXXXXXXX", last4: "4455"}) === "··4455" && X.bankAccNo({acct: "", last4: ""}) === "",
    "(fix r6, M5) an account is named by its known last 4, else by its mask as kept, never by a mask's first digits as '··NNNN' (" + X.bankAccNo(KN) + ", " + X.bankAccNo(K1) + ")");
  for (const raw of ["XXXXXXXX4455", "XXXXXXXX9900", "556677889900"]){ const d = dec(KN, raw, ""); ok(!/··2233/.test(d.w) && (!/this bank account’s \(/.test(d.w) || /this bank account’s \((starts 0011|00112233XXXX)/.test(d.w)), "(fix r6, M5) statement " + raw + " on 00112233XXXX/2233: when asked, the words never say '··2233'; the account, when named, is named by its mask (" + d.kind + " | " + d.w + ")"); }
  ok(dec(KN, "556677889900", "").kind === "which" && dec(KN, "0099XXXXXXXX", "").kind === "which", "(fix r6, M5) control: a statement whose digits are not the mask's is still asked"); }
// (fix round 4, M2) a ledger number in Tally with words, an IFSC or a branch code beside it: the person's say for the
// statement, kept with the number as the decision reads it (bankStNo().full), holds: ready
{ for (const no of ["009988776655 (Axis br)", "ZETA0001234 009988776655", "009988776655 Br 0263", "009988776655"]){
    const c = co([A]); c.choices["bank:a1"] = {value: "Zeta Bank Cur", state: "confirmed"};
    const st = {acct: "001122334455", bank: "Zeta Bank", acctId: "a1"}, ls = [L("Zeta Bank Cur", no)];
    const d1 = X.bankLedgerDecide(c, c.bankAccounts[0], null, ls, st);
    st.ledOk = {name: "Zeta Bank Cur", no: X.bankStNo(no).full};
    const d2 = X.bankLedgerDecide(c, c.bankAccounts[0], null, ls, st);
    ok(d1.mismatch === "Zeta Bank Cur" && d2.kind === "ready", "(fix r4, M2) ledger number '" + no + "': asked, and the say kept with the decision's reading of it holds (" + d1.kind + " -> " + d2.kind + ")"); } }
ok(bad === 0, "brute force: " + cases + " cases, " + bad + " wrong: " + badGo + " where FinCom goes on (posts) while another account fits or its own does not, " + (bad - badGo) + " where a question leaves out an account that fits (" + Math.round((Date.now() - t0) / 1000) + " s)");

console.log((fails ? fails + " FAILED, " : "all passed, ") + oks + " ok (" + FIT.length + " numbers, " + RD.length + " readings, " + CHK.length + " account sets, " + DEC.length + " decisions)");
process.exit(fails ? 1 : 0);
