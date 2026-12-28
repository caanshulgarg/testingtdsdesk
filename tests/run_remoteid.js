// node tests/run_remoteid.js - next-fix-remoteid (the owner's approval of 08-Dec-2026: "yes, but this should not hamper
// time"). Every voucher FinCom sends went as ACTION="Create" with no REMOTEID, so a resend made a second voucher in Tally.
// Now each carries REMOTEID="FinCom-<the id of its TDSDesk tag>" (a bank line's with a second hash of its fingerprint),
// so Tally alters that same voucher on a resend (Tally's own export writes REMOTEID = the voucher's GUID with
// ACTION="Create": tests/fixtures/real-tally-7.1-json/daybook-1apr-http.xml; an import with a REMOTEID Tally holds alters
// it, counted ALTERED). The app's own code (src/js read by name as tests/harness.js does; app/src/lib/asstEntries.js read
// the same way), made-up data only:
//   1. a purchase bill, a debit note, a sales invoice, a credit note, a bank payment and receipt, an Ask FinCom entry:
//      each VOUCHER tag carries one REMOTEID, ASCII letters, digits and "-" only, "FinCom-" + the tag's id; the same
//      entry built twice (and its bank line from a statement uploaded again: a new row id, the same fingerprint) gives
//      the same REMOTEID; two entries give two; the narration keeps "TDSDesk:<id>"; ISCANCELLED No (an alter of a
//      voucher cancelled in Tally makes it a live one again)
//   2. the round 19 second-send test (the owner's box, posting company confirmed, a typed id) sends "FinCom-<typed>";
//      not confirmed: the entry's own; remoteIdTrial as before
//   3. a payroll voucher (bridge 2.5.18's FinComPayrollImport pin: no REMOTEID, Create only) carries none
//   4. Tally's reply ALTERED 1 (CREATED 0) reads as posted ("Altered in Tally"), never refused; a bill is marked posted
//   5. the bridge (bridge-go, its own Go tests, never changed): the posting shapes regenerated from these builders go
//      through its real posting path (TestRealPostingShapesPass, TestPostShapesCurrent); skipped when Go is not here
const fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm");
const {spawnSync} = require("child_process");
const {load} = require("./harness");
const ROOT = path.join(__dirname, ".."), SRC = path.join(ROOT, "src", "js");
const ORDER = JSON.parse(fs.readFileSync(path.join(SRC, "ORDER.json"), "utf8"));
const shared = ["server/_shared/names.js", "server/_shared/gst3b.js"].map(f => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/^export .*$/m, ""));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "remoteid-"));
const html = path.join(TMP, "index.html");
fs.writeFileSync(html, '<script id="app-main">\n' + shared.concat(ORDER.map(f => fs.readFileSync(path.join(SRC, f), "utf8"))).join("\n") + "\n</script>");
const {ctx, x} = load(html, ["uid", "GSTIN_RE", "xesc", "r2", "num", "amt", "toTallyDate", "fmtDate", "MONTHS", "voucherXml", "vchNoFor", "remoteIdFor", "remoteIdTrial",
  "salesVoucherXml", "GST_STATES", "stateOfGstin", "fpHash", "vchTypeOf", "billVt", "salesVt", "salesAgainstOf", "bankSalaryCc", "bankVoucherXml", "OWN_BANK",
  "ledCmp", "knownLedgersCache", "knownLedgers", "ledgerKey", "exactLedger", "tallyLedgerName", "pvText", "voucherPreview",
  "postAltered", "postTaken", "postAlready", "postCheckFail", "postWord", "postTallyMark"]);
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const LIST = ["ZZ Made Up Supplies", "ZZ Made Up Buyer", "HDFC Bank", "Purchase 18%", "Input CGST 9%", "Input SGST 9%", "Sales 18%", "Output CGST 9%", "Output SGST 9%", "TDS Payable", "Rent", "Salary", "Salary Payable"]
  .map(n => ({name: n, group: /Bank/.test(n) ? "Bank Accounts" : "Sundry Creditors"}));
const b = {cid: "c1", ledgers: {list: LIST, importedAt: 1}, newLed: [], salesRef: []};
const co = {id: "c1", name: "ZZ Made Up Traders", gstin: "27AAACZ1234Z1Z5", voucherType: "Purchase", billwise: false, bankAccounts: [{id: "a1", ledger: "HDFC Bank"}], tdsLedgers: {}, postTo: "ZZ Made Up Traders"};
Object.assign(ctx, {Ledgers: {memo: (k, f) => f(), cid: () => "c1", list: () => LIST, ver: 1}, B: () => b, hasLedgerList: () => true, narrationFor: e => e.narr,
  SL: () => ({cfg: {voucherType: "Sales", creditNoteType: "Credit Note"}}), salesCmpGstin: (v, c) => c.gstin || "", salesOwnStates: () => ["27"], salesRegOf: () => ({code: "27", gstin: co.gstin}), salesLines: v => v.lines,
  normInvNo: s => String(s || "").toUpperCase(), salesOfNo: () => [], bankLedgers: () => ({tds: "TDS Payable"}), bankSalesOf: () => [], bankSalesAlloc: () => [], isOwnBank: () => false, CO: () => co, plainMsg: m => String(m || "")});
ctx.S = {bank: b, sales: {cfg: {voucherType: "Sales"}}, companies: {c1: co}};

const asstSrc = fs.readFileSync(path.join(ROOT, "app", "src", "lib", "asstEntries.js"), "utf8").replace(/^import .*$/mg, "").replace(/^export (?=(async )?function|const|let)/mg, "")
  .replace(/^if \(typeof globalThis[^\n]*$/m, "");
const actx = {console, Math, JSON, Date, Map, Set, Array, Object, String, Number, RegExp, parseFloat, crypto: require("crypto").webcrypto,
  xesc: x.xesc, toTallyDate: x.toTallyDate, num: x.num, r2: x.r2, ledNm: ctx.ledNm, remoteIdFor: x.remoteIdFor};
vm.createContext(actx);
vm.runInContext(asstSrc + "\n;globalThis.__a = {draftVoucherXml, groupsOf};", actx);
const A = actx.__a;

// ---- the vouchers of every kind FinCom sends, from made-up entries
const bill = (id, note) => x.voucherXml({id, narr: "Bill ZM/" + id, noteKind: note ? "credit" : "", x: {invoiceDate: "2026-11-21", invoiceNo: "ZM/" + id, vendorName: "ZZ Made Up Supplies"}, partyLedger: "ZZ Made Up Supplies",
  snapshot: {lines: [{ledger: "Purchase 18%", side: "Dr", amt: 1000}, {ledger: "Input CGST 9%", side: "Dr", amt: 90}, {ledger: "Input SGST 9%", side: "Dr", amt: 90}, {ledger: "ZZ Made Up Supplies", side: "Cr", amt: 1180, role: "party"}]}}, co);
const sale = (id, note) => x.salesVoucherXml({id, customerLedger: "ZZ Made Up Buyer", source: "created", x: {date: "2026-11-22", number: "INV-" + id, customerName: "ZZ Made Up Buyer", customerGstin: "27AABCZ1234A1Z5", total: 1180, noteKind: note ? "credit" : ""},
  lines: [{side: "Dr", ledger: "ZZ Made Up Buyer", amt: 1180, role: "party"}, {side: "Cr", ledger: "Sales 18%", amt: 1000}, {side: "Cr", ledger: "Output CGST 9%", amt: 90}, {side: "Cr", ledger: "Output SGST 9%", amt: 90}]}, co);
const bank = (id, fp, credit) => x.bankVoucherXml({id, fp, date: "2026-11-20", debit: credit ? 0 : 5000, credit: credit ? 5000 : 0, narr: "NEFT ZZ MADE UP " + fp, dec: {mode: "NEFT", utr: "UTR" + fp.length}, ledger: credit ? "ZZ Made Up Buyer" : "Rent", splits: [], tdsAtPay: 0},
  {ledger: "HDFC Bank"}, co);
const asst = id => A.draftVoucherXml({id, type: "Journal", date: "2026-11-30", narration: "Salary for Nov 2026", lines: [{ledger: "Salary", dr: "25000", cr: ""}, {ledger: "Salary Payable", dr: "", cr: "25000"}]}, co, A.groupsOf(LIST));
const fpA = "a1|2026-11-20|5000|0|120000|neft zz made up", fpB = "a1|2026-11-20|5000|0|115000|neft zz made up";
const kinds = {
  "purchase bill": [() => bill("bill-z1"), () => bill("bill-z2"), "bill-z1"],
  "debit note (a supplier's credit note)": [() => bill("bill-z3", true), () => bill("bill-z4", true), "bill-z3"],
  "sales invoice": [() => sale("sale-z1"), () => sale("sale-z2"), "sale-z1"],
  "credit note": [() => sale("sale-z3", true), () => sale("sale-z4", true), "sale-z3"],
  "bank payment": [() => bank("st1-0", fpA), () => bank("st1-1", fpB), x.fpHash(fpA)],
  "bank receipt": [() => bank("st1-2", fpA + "|r", true), () => bank("st1-3", fpB + "|r", true), x.fpHash(fpA + "|r")],
  "Ask FinCom entry": [() => asst("asst-z1"), () => asst("asst-z2"), "asst-z1"]
};
const ridOf = s => { const m = String(s).match(/^<VOUCHER\b[^>]*>/); return m && (m[0].match(/ REMOTEID="([^"]*)"/) || [])[1]; };
console.log("1. every voucher kind carries a stable ASCII REMOTEID");
const all = new Set();
for (const [k, [one, other, fid]] of Object.entries(kinds)){
  const a = one(), a2 = one(), c = other(), r = ridOf(a);
  ok(!!r && (a.match(/REMOTEID=/g) || []).length === 1, k + ": one REMOTEID on its VOUCHER tag (" + r + ")");
  ok(/^FinCom-[A-Za-z0-9]+(-[a-z0-9]+)?$/.test(r || "") && /^[\x20-\x7e\n]*$/.test(a), k + ": ASCII only, FinCom- + letters and digits");
  ok(r === "FinCom-" + String(fid).replace(/[^A-Za-z0-9]/g, "") || (r || "").startsWith("FinCom-" + String(fid).replace(/[^A-Za-z0-9]/g, "") + "-"), k + ": the id of its TDSDesk tag (" + fid + ")");
  ok(ridOf(a2) === r, k + ": the same entry built twice: the same REMOTEID");
  ok(ridOf(c) && ridOf(c) !== r && !all.has(ridOf(c)), k + ": another entry: another REMOTEID (" + ridOf(c) + ")");
  ok(a.includes("TDSDesk:" + fid), k + ": the narration keeps TDSDesk:" + fid);
  ok(/<VOUCHER VCHTYPE="[^"]*" ACTION="Create" OBJVIEW="Accounting Voucher View" REMOTEID="[^"]*">/.test(a), k + ": still ACTION=\"Create\" (a new id is created; a held one is altered by Tally)");
  ok(/<ISCANCELLED>No<\/ISCANCELLED>/.test(a), k + ": ISCANCELLED No (an alter of a voucher cancelled in Tally makes it live)");
  all.add(r); all.add(ridOf(c));
}
ok(all.size === Object.keys(kinds).length * 2, "no two entries of any kind share a REMOTEID (" + all.size + ")");
// a bank line of a statement uploaded again: a new row id, the same fingerprint: the same REMOTEID; another fingerprint
// whose short tag happened to be the same would still differ by the second hash
ok(ridOf(bank("st2-77", fpA)) === ridOf(bank("st1-0", fpA)), "bank: the statement uploaded again (new row id, same fingerprint): the same REMOTEID");
ok(x.remoteIdFor({id: "abc"}, null, "fp one") !== x.remoteIdFor({id: "abc"}, null, "fp two"), "bank: two fingerprints with the same short tag still give two REMOTEIDs");
ok(x.remoteIdFor({id: ""}, co) === "" && x.remoteIdFor(null, co) === "", "no id: no REMOTEID");

console.log("2. the round 19 second-send test");
const coT = Object.assign({}, co, {postRemoteId: true, postRemoteIdFixed: "bill-z1"});
ctx.choiceGet = (c, k) => ({value: c.postTo, state: c.postToState || "confirmed"});
ok(ridOf(x.voucherXml({id: "bill-dup", narr: "Dup", x: {invoiceDate: "2026-11-21", invoiceNo: "ZM/9", vendorName: "ZZ Made Up Supplies"}, partyLedger: "ZZ Made Up Supplies",
  snapshot: {lines: [{ledger: "Rent", side: "Dr", amt: 10}, {ledger: "ZZ Made Up Supplies", side: "Cr", amt: 10, role: "party"}]}}, coT)) === ridOf(bill("bill-z1")), "the typed id: the first bill's own REMOTEID (FinCom-billz1)");
ok(x.remoteIdTrial(coT) === true && x.remoteIdTrial(co) === false, "remoteIdTrial: on with the box and a typed id, off otherwise");
const coU = Object.assign({}, coT, {postToState: "guessed"});
ok(x.remoteIdFor({id: "bill-z5"}, coU) === "FinCom-billz5" && x.remoteIdTrial(coU) === false, "posting company not confirmed: the entry's own REMOTEID, no trial");

console.log("3. payroll: no REMOTEID (bridge 2.5.18's payroll pin: Create only)");
const pay = fs.readFileSync(path.join(ROOT, "app", "src", "lib", "tallyPayroll.js"), "utf8");
ok(!/REMOTEID="/.test(pay.replace(/\/\/.*$/mg, "").replace(/"[^"\n]*no REMOTEID[^"\n]*"/g, "")) && /no REMOTEID/.test(pay), "tallyPayroll.js builds no REMOTEID (the bridge refuses one on a payroll voucher)");

console.log("4. Tally's reply ALTERED 1 reads as posted");
const alt = {id: "bill-z1", ok: true, byReply: true, verified: false, created: 0, altered: 1, errors: 0, exceptions: 0, batchN: 1, lastVchId: "0", vchId: "0", altered1: true};
ok(x.postTaken(alt) === true, "postTaken: an altered voucher is posted");
ok(x.postWord(alt) === "Altered in Tally", "postWord: \"Altered in Tally\" (" + x.postWord(alt) + ")");
ok(!x.postAlready(alt) && !x.postCheckFail(alt), "never \"Already in Tally\" nor a failed check");
ok(x.postTallyMark(alt) === null, "a Tally id of 0 on an altered reply is not kept as the voucher's id");
const mixed = {id: "st1-0", ok: true, byReply: true, created: 49, altered: 1, errors: 0, exceptions: 0, batchN: 50, batchEnd: "2447"};
ok(x.postTaken(mixed) === true, "a batch of 50 Tally made as 49 created + 1 altered: posted");
// the bill's own answer (src/js/96-bank-decide.js billAnswer) on that reply
const decide = fs.readFileSync(path.join(SRC, "96-bank-decide.js"), "utf8");
const ba = decide.slice(decide.indexOf("function billAnswer("), decide.indexOf("\n}\n", decide.indexOf("function billAnswer(")) + 3);
const bctx = {console, Object, String, RegExp, postAlready: x.postAlready, postCheckFail: x.postCheckFail, postTaken: x.postTaken, plainMsg: m => String(m || ""), num: x.num,
  billPosted: (cid, e) => { e.posted = true; }, billAlready: () => {}, billUnconf: () => "", unapply: () => {}};
vm.createContext(bctx); vm.runInContext(ba + "\n;globalThis.__b = billAnswer;", bctx);
const e1 = {id: "bill-z1"};
ok(bctx.__b(e1, alt, {cid: "c1", tname: "ZZ Made Up Traders", now: "2026-12-08T10:00:00Z"}) === "posted" && e1.posted === true, "billAnswer: \"posted\", the bill marked posted (never refused)");
const bridgeGo = fs.readFileSync(path.join(ROOT, "bridge-go", "post.go"), "utf8");
ok(/trusted := created\+altered == s && errs == 0 && exc == 0 && len\(lineErr\) == 0/.test(bridgeGo) && /b\["ok"\], b\["verified"\], b\["byReply"\], b\["message"\] = true, false, true, ""/.test(bridgeGo),
  "the bridge (post.go, read only): CREATED + ALTERED == the vouchers sent, no errors: ok, byReply (an alter is taken)");

console.log("5. the bridge's own posting path (bridge-go, unchanged)");
const gen = spawnSync(process.execPath, [path.join(__dirname, "gen_post_shapes.js")], {encoding: "utf8"});
ok(gen.status === 0, "tests/gen_post_shapes.js wrote the posting shapes from these builders" + (gen.status ? ": " + (gen.stderr || gen.stdout).slice(0, 300) : ""));
const shapes = fs.readdirSync(path.join(__dirname, "fixtures", "post-shapes")).filter(f => f.endsWith(".xml")).map(f => fs.readFileSync(path.join(__dirname, "fixtures", "post-shapes", f), "utf8"));
const vchs = shapes.join("\n").match(/<VOUCHER\b[^>]*>/g) || [];
ok(vchs.length > 0 && vchs.every(t => / REMOTEID="FinCom-[A-Za-z0-9-]+"/.test(t)), "every voucher of the shapes carries REMOTEID (" + vchs.length + ")");
const go = spawnSync("go", ["version"], {encoding: "utf8"});
if (go.status !== 0) console.log("  skip the bridge's Go tests: Go is not on this computer");
else {
  const t = spawnSync("go", ["test", "-count=1", "-run", "TestRealPostingShapesPass|TestPostShapesCurrent|TestPostingRuleAndPinAgree", "."], {cwd: path.join(ROOT, "bridge-go"), encoding: "utf8", timeout: 600000,
    env: Object.assign({}, process.env, {GOFLAGS: "-mod=mod"})});
  const out = (t.stdout || "") + (t.stderr || "");
  ok(t.status === 0 && /\bok\b/.test(out), "bridge-go: the real posting path takes each shape as it is (" + out.trim().split("\n").slice(-1)[0] + ")");
}
fs.rmSync(TMP, {recursive: true, force: true});
console.log(fails ? "FAILED: " + fails : "ALL PASSED");
process.exit(fails ? 1 : 0);
