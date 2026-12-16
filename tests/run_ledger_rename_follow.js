// node run_ledger_rename_follow.js - next-fix-postfails (the owner, 16-Dec-2026: "pls see these type of small errors which
// is stopping tally to post.. pls make that happen"). A ledger renamed in Tally (same GUID; FinCom's cloud keeps the old
// name in tally_ledgers.before_clean.renamed[].from) left the lines and bills still naming the old ledger: they went to
// Tally under the old name and Tally answered "Ledger '<old>' does not exist!" (166 bank lines of one client on staging).
// FinCom now follows the rename by itself: the old name finds the ledger's name now (exactLedger), so the line is posted
// under the name Tally holds. A name Tally still has wins over a rename; an old name two ledgers claim follows neither.
// Runs the built app's own code (site-test/index.html) on made-up names; no client data.
const {load, HTML} = require("./harness");
const {ctx, x} = load(HTML, ["ledgerKey", "ledCmp", "ledWas", "knownLedgersCache", "knownLedgers", "exactLedger"]);
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// the cloud's rows as readCloud gets them (made-up names)
const rows = [
  {name: "Suspense", parent: "Suspense A/c", before_clean: {renamed: [{from: "Suspence", at: "2026-12-14T09:16:35Z", confirm: true}]}},
  {name: "Alpha Traders LLP", parent: "Sundry Creditors", before_clean: {renamed: [{mergedFrom: "Alpha Traders", at: "2026-12-01T00:00:00Z"}]}},
  {name: "Beta One", parent: "Sundry Debtors", before_clean: {renamed: [{from: "Beta", at: "2026-12-01T00:00:00Z"}]}},
  {name: "Beta Two", parent: "Sundry Debtors", before_clean: {renamed: [{from: "Beta", at: "2026-12-02T00:00:00Z"}]}},
  {name: "Gamma New", parent: "Sundry Debtors", before_clean: {renamed: [{from: "Gamma Old", at: "2026-12-01T00:00:00Z"}]}},
  {name: "Gamma Old", parent: "Sundry Debtors", before_clean: null},
  {name: "HDFC Bank", parent: "Bank Accounts", before_clean: null}];

// ledWas: the names a cloud row was known by before (from or mergedFrom), cleaned; none: []
ok(JSON.stringify(x.ledWas(rows[0])) === '["Suspence"]', "the old name of a rename is kept (" + JSON.stringify(x.ledWas(rows[0])) + ")");
ok(JSON.stringify(x.ledWas(rows[1])) === '["Alpha Traders"]', "the old name of a merge is kept");
ok(x.ledWas(rows[6]).length === 0 && x.ledWas(null).length === 0 && x.ledWas({before_clean: {renamed: "x"}}).length === 0, "no rename: nothing");
ok(JSON.stringify(x.ledWas({before_clean: {renamed: [{from: "Akash Singh&#13;&#10;"}]}})) === '["Akash Singh"]', "an old name with a hidden line break is cleaned");

// the list as Ledgers keeps it: {name, group, was}
const list = rows.map(r => Object.assign({name: r.name, group: r.parent}, x.ledWas(r).length ? {was: x.ledWas(r)} : {}));
ctx.Ledgers = {memo: (k, f) => f(), cid: () => "c1", list: () => list, ver: 1};
ctx.B = () => ({cid: "c1", newLed: [{name: "Delta New Pvt Ltd", group: "Sundry Creditors", sent: false}], ledgers: {importedAt: ""}});

ok(x.exactLedger("Suspence") === "Suspense", "a line naming the old ledger goes under the name Tally holds now (" + x.exactLedger("Suspence") + ")");
ok(x.exactLedger("suspence ") === "Suspense", "any case, a space at the end");
ok(x.exactLedger("Alpha Traders") === "Alpha Traders LLP", "a ledger merged into another in Tally: the one that keeps the name");
ok(x.exactLedger("Beta") === null, "an old name two ledgers claim follows neither (nothing guessed)");
ok(x.exactLedger("Gamma Old") === "Gamma Old", "a name Tally still has wins over a rename that once used it");
ok(x.exactLedger("Suspense") === "Suspense" && x.exactLedger("HDFC Bank") === "HDFC Bank", "names Tally has: as before");
ok(x.exactLedger("Delta New Pvt Ltd") === "Delta New Pvt Ltd", "a ledger made here waiting for Tally: as before");
ok(x.exactLedger("Never There") === null, "a name never in Tally: still not found");

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
