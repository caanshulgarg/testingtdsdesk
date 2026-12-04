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
const ctx = {console, Ledgers: {chain: () => [], list: () => []}, choiceGet: (co, k) => (co && co.choices && co.choices[k]) || null};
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
  [A, "99/11/22/33/4455", false], [A, "XXXXXXXXX9X55", false], [A, "0011XXXXXX55", true], [A, "1122XXXX4455", false],
  [A, "0011XX4455", true], [A, "0011XXXX", true], [A, "1234....4455", false], [A, "0011....4455", true], [A, "2233....4455", false],
  [A, "A/c No. 0011 2233 4455 (SB)", true], [A, "XXXX1234 - Main Br", false], [A, "ZETA0001234 XXXXXXXX4455", true],
  [A, "XXXXXXXX4455 Br 0263", true], [A, "A/c # 001122334455", true], [A, "XXXXXXXXXXXX", null], [A, "4455", true],
  [A, "9955", false], [A, "55", true], [A, "22334455", true], [A, "1122334455", true], [A, "91122334455", false],
  [A, "0263001122334455", true], [A, "XXXX001122334455", true], [A, "XX9X XXXX XXXX 4455", false], [A, "XXXX XX33 4455", true],
  [A, "•••• •••• 4455", true], [A, "●●●●●●●●9955", false],
  [A, "xxxxxxxx4455", true], [A, "0011 XXXX XXXX 4455", true], [A, "XX22XX4455", true], [A, "XX99XX4455", false],
  [A, "XXXX22XXXXXX", true], [A, "XXXX33XXXX", false], [A, "XXXX.XXXX.4455", true], [A, "0011 2233 4456", false],
  [A, "XXXX-XXXX-4X55", true], [A, "XXXX-XXXX-9X55", false], [A, "X0XXXXXXXXXX4455", false], [A, "1XXXXXXX4455", false],
  [B, "XXXX XXXX 99XX", false], [B, "XXXXXXXX9X55", false], [B, "XXXX XXXX 9955", false], [B, "XXXX XXXX 44XX", true],
  [B, "XXXXXXXX4455", true], [B, "001122334455", true], [B, "556677889900", false], [B, "99XXXXXXXXXX", false],
  [B, "XXXXXXXXXXXX", null], [B, "4455", true], [B, "9911/22/334455", true], [B, "1234....9455", false],
  [C, "XXXX XXXX 99XX", false], [C, "XXXXXXXX4455", true], [C, "0011XXXX4455", true], [C, "XXXXXXXX9X55", false], [C, "XXXX4455", true],
  [D, "001122334455", true], [D, "XXXX XXXX 44XX", true], [D, "00XXXXXX4455", false], [D, "XXXXXX4455", true], [D, "XXXXXX9455", false],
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
const w1 = dec([A], "Zeta Bank", ZL, "XXXX XXXX 99XX").words, w2 = dec([A], "Zeta Bank", ZL, "XXXX33XXXX").words;
ok(/\(XXXX XXXX 99XX\)/.test(w1) && !/··99/.test(w1), "a mask said as printed, never as ··99 (" + w1 + ")");
ok(/only a few digits from the middle/.test(w2), "middle digits only, another length: said so (" + w2 + ")");

// (review 10, low 6) Bank settings and tying at upload (src/js/60-choices.js bankFullNo): a dotted mask is not a full number
for (const [raw, want] of [["2233....4455", ""], ["0011 2233 4455", "001122334455"], ["1234\u20264455", ""], ["????22334455", ""], ["0011.2233.4455", "001122334455"]])
  ok(X.bankFullNo(raw) === want, "bankFullNo('" + raw + "') is '" + want + "' (got '" + X.bankFullNo(raw) + "')");

console.log((fails ? fails + " FAILED, " : "all passed, ") + oks + " ok (" + FIT.length + " numbers, " + RD.length + " readings, " + CHK.length + " account sets, " + DEC.length + " decisions)");
process.exit(fails ? 1 : 0);
