// node tests/run_payroll_journal_xml.js - next-fix-payroll-xml (11-Dec-2026). Tally refused FinCom's payroll journal
// ("created 0 of 1, exceptions 1", no reason): every ledger in it was a pay head of Tally's payroll, and Tally keeps such a
// line split by employee (the client's own journals carry each employee as a cost centre under the Primary Cost
// Category). Made-up names and figures only:
//   1. the journal's XML (app/src/lib/asstEntries.js draftVoucherXml, the one builder Post and Download use) with each
//      line's employees: byte for byte tests/fixtures/payroll_journal_centres.xml (CATEGORYALLOCATIONS.LIST > CATEGORY,
//      ISDEEMEDPOSITIVE, COSTCENTREALLOCATIONS.LIST > NAME, AMOUNT signed as the line); a line with none: as before
//   2. the sheet's names to Tally's employees (tallyPayroll.js journalCentres): case and punctuation folded, the employee's
//      own category; one Tally lacks, two that match, or a line across two categories: said, nothing sent
//   3. the checks before Post (voucherProblems): shares that do not add up to the line refused
//   4. the bridge (bridge-go costalloc2526.go, its Go test TestCostAllocJournal) takes the fixture and refuses it tampered;
//      skipped when Go is not here
const fs = require("fs"), path = require("path"), vm = require("vm");
const {spawnSync} = require("child_process");
const ROOT = path.join(__dirname, ".."), FIX = path.join(__dirname, "fixtures", "payroll_journal_centres.xml");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
// the app's helpers the builder uses, as plain as the app's own (ASCII names here)
const xesc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const toTallyDate = (d) => String(d || "").replace(/-/g, "");
const num = (v) => Number(v) || 0, r2 = (v) => Math.round(v * 100) / 100;
const asstSrc = fs.readFileSync(path.join(ROOT, "app", "src", "lib", "asstEntries.js"), "utf8").replace(/^import .*$/mg, "").replace(/^export (?=(async )?function|const|let)/mg, "")
  .replace(/^if \(typeof globalThis[^\n]*$/m, "");
const actx = {console, Math, JSON, Date, Map, Set, Array, Object, String, Number, RegExp, parseFloat, crypto: require("crypto").webcrypto, xesc, toTallyDate, num, r2, ledNm: (s) => s, remoteIdFor: () => ""};
vm.createContext(actx);
vm.runInContext(asstSrc + "\n;globalThis.__a = {draftVoucherXml, groupsOf, voucherProblems, ledgerIndex};", actx);
const A = actx.__a;

(async () => {
  const TP = await import(path.join(ROOT, "app", "src", "lib", "tallyPayroll.js"));
  const co = {id: "c1", createOptional: false};
  // the night's lines (server/_shared/dailyjournals.js withCentres): sheet names, the shares of each payroll ledger's line
  const night = [
    {ledger: "Basic Salary", dr: 48000.11, cr: "", cc: [{name: "made up  one", amt: 30000}, {name: "Made-Up Two", amt: 18000.11}]},
    {ledger: "PF Payable", dr: "", cr: 3600, cc: [{name: "made up  one", amt: 1800}, {name: "Made-Up Two", amt: 1800}]},
    {ledger: "GMC Recovery", dr: "", cr: 500},
    {ledger: "Salary Payable", dr: "", cr: 43900.11, cc: [{name: "made up  one", amt: 28200}, {name: "Made-Up Two", amt: 15700.11}]},
  ];
  const emps = [{name: "Made Up One", category: "Primary Cost Category"}, {name: "Made Up Two", category: ""}, {name: "Made Up Group", group: true}];
  console.log("2. the sheet's names to Tally's employees");
  const jc = TP.journalCentres(night, emps);
  ok(!jc.why && jc.lines[0].cc.map((c) => c.cat + "|" + c.name + "|" + c.amt).join(",") === "Primary Cost Category|Made Up One|30000,Primary Cost Category|Made Up Two|18000.11", "case, spaces and punctuation folded to Tally's names; the employee's category, none: Primary Cost Category " + (jc.why || ""));
  ok(!jc.why && !("cc" in jc.lines[2]), "a line with no split stays as it was");
  const miss = TP.journalCentres(night, emps.slice(0, 1));
  ok(/Create the employee “Made-Up Two” in Tally/.test(miss.why || ""), "an employee Tally lacks: said, nothing made (" + miss.why + ")");
  const twin = TP.journalCentres(night, emps.concat([{name: "MADE UP ONE"}]));
  ok(/Two employees in Tally/.test(twin.why || ""), "two employees in Tally matching one sheet name: never guessed");
  const cats = TP.journalCentres(night, [{name: "Made Up One", category: "Primary Cost Category"}, {name: "Made Up Two", category: "Made Up Branch"}]);
  ok(/more than one cost category/.test(cats.why || ""), "a line across two cost categories: said (Tally needs each to carry the whole line)");
  const unknown = TP.journalCentres(night, []);
  ok(!unknown.why && unknown.lines[0].cc[0].name === "made up  one" && unknown.lines[0].cc[0].cat === "Primary Cost Category", "FinCom's copy of the employees empty: the sheet's names as they are (Tally decides)");

  console.log("1. the journal's XML, byte for byte the fixture");
  const v = {id: "dc-payroll-202610-made-up", type: "Journal", date: "2026-10-31", narration: "Salary for Oct 2026 as per the salary sheet (2 employees)", lines: jc.lines};
  const x = A.draftVoucherXml(v, co, A.groupsOf([]));
  if (process.env.WRITE_FIXTURE) fs.writeFileSync(FIX, x);
  ok(fs.existsSync(FIX) && fs.readFileSync(FIX, "utf8") === x, "the payroll journal with its employees: byte for byte tests/fixtures/payroll_journal_centres.xml");
  ok((x.match(/<CATEGORYALLOCATIONS\.LIST>/g) || []).length === 3 && (x.match(/<COSTCENTREALLOCATIONS\.LIST>/g) || []).length === 6, "a category on each payroll ledger's line (3), an employee in each (6)");
  ok(x.includes("<LEDGERNAME>Basic Salary</LEDGERNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<AMOUNT>-48000.11</AMOUNT>\n<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<COSTCENTREALLOCATIONS.LIST>\n<NAME>Made Up One</NAME>\n<AMOUNT>-30000.00</AMOUNT>"),
    "a debit's employees signed as the line (negative), under the line's own amount");
  ok(x.includes("<LEDGERNAME>GMC Recovery</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>500.00</AMOUNT>\n</ALLLEDGERENTRIES.LIST>"), "a line with no employees: exactly as before");
  const plain = A.draftVoucherXml(Object.assign({}, v, {lines: night.map((l) => ({ledger: l.ledger, dr: l.dr, cr: l.cr}))}), co, A.groupsOf([]));
  ok(!/CATEGORYALLOCATIONS|COSTCENTRE/.test(plain), "a journal with no splits: no cost allocation at all (as before)");

  console.log("3. the checks before Post");
  const pr = A.voucherProblems(v, null, null).filter((w) => !/^FinCom has no Tally ledger list/.test(w));
  ok(!pr.length, "the split journal passes the checks, Dr = Cr " + pr.join(" "));
  const idx = A.ledgerIndex(["PF Payable", "GMC Recovery", "Salary Payable"].map((name) => ({name})));
  ok(A.voucherProblems(v, idx, null).some((w) => /“Basic Salary” is not a ledger in the client's Tally/.test(w)), "a split line's ledger is still checked against Tally's ledgers");
  const bad = JSON.parse(JSON.stringify(v)); bad.lines[0].cc[1].amt = 18000.1;
  ok(A.voucherProblems(bad, null, null).some((w) => /Line 1: the employees' shares do not add up to it/.test(w)), "a split a paisa short: refused before Post");

  console.log("4. the bridge's own check (bridge-go TestCostAllocJournal)");
  const go = spawnSync("go", ["version"], {encoding: "utf8"});
  if (go.status !== 0) console.log("  skip (no Go here)");
  else { const r = spawnSync("go", ["test", "-count=1", "-run", "TestCostAllocJournal", "."], {cwd: path.join(ROOT, "bridge-go"), encoding: "utf8", timeout: 300000});
    ok(r.status === 0, "the bridge takes the fixture and refuses it tampered" + (r.status === 0 ? "" : ": " + (r.stdout + r.stderr).split("\n").filter((l) => /FAIL|_test\.go/.test(l)).slice(0, 5).join(" | "))); }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
