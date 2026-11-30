// node tests/run_bank_amount_checked.js — a bank line held by the running-balance check, released by a person who
// checked its amount against the bank's copy (next-bank-amount-checked; the owner, 30-Nov-2026: "bank posting should not
// be held"). checkBalances (src/js/22-bank-guards.js) read by name from the built one-file site. Made-up lines only.
//   R2. the confirmation holds only while the line's date, withdrawal and deposit are the ones confirmed; any change
//       drops it and the line is held again
//   R4. confirming a line never releases another: the next line is checked against the confirmed line's printed balance,
//       or, when it has none (Claude read it without), the last balance known before it moved by its amount
//   (unchanged) a sheet's line without a balance (not Claude's) leaves the next line as today
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const names = ["num", "r2", "checkBalances"], parts = names.map(n => { const k = decl.findIndex(d => d.name === n); return k < 0 ? "" : JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
const ctx = {console, Math, JSON, Date, Set, Map, Array, Object, String, Number, RegExp, isFinite, parseFloat, globalThis: null}; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {checkBalances};", ctx);
const {checkBalances} = ctx.__x;
// opening 1,000.00: +500 -> 1,500; -200 -> 1,300 (the bank's copy also has a line of -100 the file left out); -50 -> 1,250
const L = (date, debit, credit, balance, o) => Object.assign({date, narr: "PARTY " + date, debit, credit, balance, dirSure: true}, o || {});
const base = () => [L("2026-04-02", 0, 500, 1500), L("2026-04-05", 200, 0, 1300), L("2026-04-09", 50, 0, 1250)];
const conf = r => ({debit: r.debit, credit: r.credit, date: r.date, by: "a.person@example.com", at: "2026-11-30T10:00:00Z"});
console.log("R2. the confirmation is of exactly this amount");
{ const rows = base(); rows[1].debit = 300;                       // misread: 300 where the bank shows 200
  let chk = checkBalances(rows, {opening: 1000});
  ok(rows[1].balOk === false && chk.bad === 1, "a line that does not follow the running balance is held (" + rows[1].balOk + ")");
  rows[1].amtOk = conf(rows[1]); chk = checkBalances(rows, {opening: 1000});
  ok(rows[1].balOk === null && rows[1].amtOk && chk.bad === 0 && chk.okRows === 1, "confirmed: not held, counted apart as checked by a person (bad " + chk.bad + ", okRows " + chk.okRows + ")");
  for (const [w, f] of [["its withdrawal", r => { r.debit = 310; }], ["its date", r => { r.date = "2026-04-06"; }], ["its side", r => { r.credit = r.debit; r.debit = 0; }]]){
    const q = base(); q[1].debit = 300; q[1].amtOk = conf(q[1]); f(q[1]); const c = checkBalances(q, {opening: 1000});
    ok(q[1].balOk === false && !q[1].amtOk && c.okRows === 0, "changed " + w + ": the confirmation is dropped, held again");
  }
}
console.log("R4. a confirmed line never releases another");
{ const rows = base(); rows[1].debit = 300; rows[1].amtOk = conf(rows[1]); rows[2].balance = 1100;   // the next line's own balance is wrong too
  const chk = checkBalances(rows, {opening: 1000});
  ok(rows[2].balOk === false && chk.bad === 1, "the next line is still checked against the confirmed line's printed balance: held (" + rows[2].balOk + ")"); }
{ // probe I: Claude read line 2 without its balance; a person confirms it; line 3's balance is wrong
  const rows = base().map(r => Object.assign(r, {needBal: true})); rows[1].balance = null;
  let chk = checkBalances(rows, {opening: 1000});
  ok(rows[1].balOk === false, "a line Claude read without its balance is held");
  ok(rows[2].balOk === true, "the next line is checked against the balance before it moved by that line's amount: 1,500 - 200 - 50 = 1,250 fits (" + rows[2].balOk + ")");
  rows[1].amtOk = conf(rows[1]); rows[2].balance = 1100; chk = checkBalances(rows, {opening: 1000});
  ok(rows[1].balOk === null && rows[2].balOk === false && chk.bad === 1, "confirmed, and the next line's wrong balance is still held, never “nothing before it, so it fits” (" + rows[2].balOk + ")");
  const q = base().map(r => Object.assign(r, {needBal: true})); q[1].balance = null; q[2].balance = 1100; checkBalances(q, {opening: 1000});
  ok(q[2].balOk === false, "unconfirmed, the same: the next line is not let through either"); }
{ const rows = base(); rows[1].balance = null;                   // a sheet's empty balance cell: as today
  checkBalances(rows, {opening: 1000});
  ok(rows[1].balOk === null && rows[2].balOk === true, "a sheet's line without a balance (not Claude's): as before"); }
console.log("review 2. never turned round on Claude's unchecked amount; held when no balance is known; a checked line kept");
{ // opening 1,000; +500 -> 1,500; Claude reads a withdrawal of 300 as 100, no balance; next a correct deposit of 100, 1,300
  const rows = [L("2026-04-02", 0, 500, 1500, {needBal: true}), L("2026-04-05", 100, 0, null, {needBal: true}), L("2026-04-09", 0, 100, 1300, {needBal: true, dirSure: false})];
  checkBalances(rows, {opening: 1000});
  ok(rows[2].credit === 100 && rows[2].debit === 0 && !rows[2].fixedDir && rows[2].balOk === false, "the line after it is not turned round to fit Claude's unchecked amount: held, as read (" + JSON.stringify([rows[2].debit, rows[2].credit, rows[2].balOk]) + ")"); }
{ const rows = [L("2026-04-02", 0, 500, null, {needBal: true}), L("2026-04-05", 200, 0, 1300, {needBal: true})];
  checkBalances(rows, {});
  ok(rows[1].balOk === false, "a first line Claude read without its balance, no opening: the next line is held, not let through (" + rows[1].balOk + ")");
  rows[0].amtOk = conf(rows[0]); checkBalances(rows, {});
  ok(rows[0].balOk === null && rows[1].balOk === false, "confirming the first line does not let the next through either (" + rows[1].balOk + ")"); }
{ const rows = base(); rows[1] = L("2026-04-05", 0, 200, 1300, {dirSure: false}); rows[1].amtOk = conf(rows[1]);   // read as a deposit; a person said so
  checkBalances(rows, {opening: 1000});
  ok(rows[1].credit === 200 && !rows[1].fixedDir && rows[1].amtOk && rows[1].balOk === null, "a checked line is never turned round by a later check: it stays as checked (" + JSON.stringify([rows[1].debit, rows[1].credit, rows[1].balOk]) + ")"); }
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
