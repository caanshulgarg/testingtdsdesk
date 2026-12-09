// node run_layout_memory_unit.mjs - the layout memory's rules (next-fix-remember, the review of d2663d70e), on made-up
// layouts only, no page:
//   1. tabKey: a month only as a word of its own or beside a figure ("Summary", "Marketing" kept); the old key still found
//   2. Payroll matchRule: the client's exact, the client's near, the firm's exact, the firm's near (90% of the headings, the
//      name and a pay column); below that none, and closestRule offers the nearest (85%)
//   3. merge3 (src/js/27-firm-account.js): two users each saving a layout on the firm record (or a client's) keep both, by
//      id, the later save winning an item; with no copy both had, the lists are joined (not "theirs")
//   4. the 24Q salary columns: the client's own Payroll layout before a firm's "person" mapping; an AI mapping kept for the
//      firm read for another client with the very headings; capKept keeps the 300 used last
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const lib = (f) => pathToFileURL(path.join(here, "..", "app", "src", "lib", f)).href;
const LK = await import(lib("layoutKeys.js"));
const PS = await import(lib("payrollSheet.js"));
const AC = await import(lib("aiColumns.js"));
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("1. tabKey");
ok(LK.tabKey("Salary Nov 2026") === LK.tabKey("Salary Dec 2026") && LK.tabKey("Salary_October") === "salary" && LK.tabKey("2026Nov") === "#" && LK.tabKey("NOV-26") === "#", "a month as a word, or beside a figure, is left out");
ok(LK.tabKey("Summary") === "summary" && LK.tabKey("Marketing Nov 2026") === "marketing#", "a month's letters inside a word stay (Summary, Marketing)");
{
  const head = ["Employee Name", "Gross", "TDS", "Net"], old = { id: "r0", fp: "p-none", map: { name: "employeename", gross: "gross", tds: "tds", net: "net" }, headers: head.map(PS.norm) };
  // a rule saved by the build before: its key made with the month taken out wherever its letters stood
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
  old.fp = "p" + hash(head.map(PS.norm).join("|") + "#" + head.length + "#" + LK.tabKeyWas("Summary Nov"));
  ok(PS.findRule(head, "Summary Dec", [old]) === old, "a Payroll rule saved under the key before is still found");
}

console.log("2. Payroll: which saved layout reads a sheet");
const H = ["Emp Code", "Employee Name", "PAN", "Basic", "HRA", "Gross Salary", "PF", "Prof Tax", "TDS", "Net Pay", "Month"];
const MAP = Object.fromEntries(Object.entries({ code: "Emp Code", name: "Employee Name", pan: "PAN", gross: "Gross Salary", pfEmp: "PF", pt: "Prof Tax", tds: "TDS", net: "Net Pay", month: "Month" }).map(([k, v]) => [k, PS.norm(v)]));
const mk = (id, head, at) => Object.assign(PS.makeRule(head, "", { map: MAP, earn: ["basic", "hra"], ded: [] }, { at }), { id });
const client = mk("c1", H, "2026-12-01"), firm = mk("f1", H, "2026-12-05");
let m = PS.matchRule(H, "", [client], [firm]);
ok(m && m.rule.id === "c1" && m.how === "rule" && m.from === "client", "the very layout: the client's own before the firm's");
const H1 = H.concat(["Bonus"]), H2 = H.concat(["Bonus", "Arrears"]);
m = PS.matchRule(H2, "", [client], [firm]);
ok(m && m.rule.id === "c1" && m.how === "near" && m.added.join() === "Bonus,Arrears", "two columns more: the client's own near rule reads it, the new columns named");
m = PS.matchRule(H1, "", [], [firm]);
ok(m && m.rule.id === "f1" && m.how === "near" && m.from === "firm", "the firm's, one column more (11 of 12, 92%): read");
m = PS.matchRule(H2, "", [], [firm]);
ok(m === null, "the firm's, two columns more (11 of 13, 85%): not read without a question");
const HR = H.map((x) => (x === "Prof Tax" ? "Professional Tax" : x));
m = PS.matchRule(HR, "", [client], [firm]);
const c = PS.closestRule(HR, [client], [firm]);
ok(m === null && c && c.same === 10 && c.of === 11, "a mapped column renamed: no rule reads it; the closest offered to start from (10 of 11 headings)");
ok(PS.closestRule(H2.concat(["Remarks"]), [], [firm]) === null, "three columns more (11 of 14, under 85%): none offered");
ok(PS.closestRule(["Name", "Amount", "Date"], [], [firm]) === null, "a sheet only a little like it: none offered (the AI reads it)");
m = PS.matchRule(H, "", [mk("c2", H.concat(["Old Column"]), "2026-11-01")], [firm]);
ok(m && m.rule.id === "c2" && m.how === "near", "order: the client's near rule before the firm's very layout (client exact, client near, firm exact, firm near)" + (m ? ": " + m.rule.id + " " + m.how : ""));
const noPay = Object.assign(mk("c3", H, "2026-12-02"), { map: { name: "employeename", tds: "tds" }, earn: [] });
m = PS.matchRule(H1, "", [noPay], []);
ok(m === null, "a near rule needs the name and a pay column (gross, net or an earning)");
const lname = PS.layoutName(H);
ok(lname === "Salary sheet: Emp Code, Employee Name, PAN… (11 columns)" && !/ZZ|Pvt/.test(lname), "the firm's copy is named by its layout, not the file's or the tab's name: " + lname);

console.log("3. merge3: two users' layouts on one record");
const src = fs.readFileSync(path.join(here, "..", "src", "js", "27-firm-account.js"), "utf8");
const grab = (re) => { const i = src.search(re); if (i < 0) throw new Error("not found: " + re); const j = src.indexOf("\n}\n", i); return src.slice(i, j + 3); };
const line = (re) => { const x = src.match(re); if (!x) throw new Error("not found: " + re); return x[0]; };
const C = vm.createContext({});
// merge3 and what follows it up to the next declaration (its merge3.list / merge3.keep), as the tests' loader takes it
const m3 = (() => { const i = src.search(/^function merge3/m), j = src.slice(i + 1).search(/\n(?:async function|function|const|let|var|class) /); return src.slice(i, i + 1 + j); })();
vm.runInContext([line(/^const NOBASE = .*$/m), line(/^function plainObj.*$/m), line(/^function sameVal.*$/m), grab(/^function stableStr/m), m3,
  "globalThis.T = {merge3, layoutKeep: merge3.keep, NOBASE};"].join("\n"), C);
const { merge3, layoutKeep, NOBASE } = C.T;
const f0 = { id: "sf0", name: "Old", at: "2026-12-01T10:00:00Z" }, fa = { id: "sfa", name: "Asha's", at: "2026-12-09T10:00:00Z" }, fb = { id: "sfb", name: "Rahul's", at: "2026-12-09T10:00:05Z" };
const base = { firmName: "ZZ Made Up & Co", sheetFormats: [f0], payrollFormats: [] };
const mine = { firmName: "ZZ Made Up & Co", sheetFormats: [f0, fa], payrollFormats: [{ id: "pa", at: "2026-12-09T10:00:00Z" }] };
const theirs = { firmName: "ZZ Made Up & Co.", sheetFormats: [f0, fb], payrollFormats: [{ id: "pb", at: "2026-12-09T10:00:01Z" }] };
let out = merge3(base, mine, theirs);
ok(out.sheetFormats.map((f) => f.id).sort().join() === "sf0,sfa,sfb" && out.payrollFormats.map((f) => f.id).sort().join() === "pa,pb", "each user's new layout kept (" + out.sheetFormats.map((f) => f.id) + ")");
ok(out.firmName === "ZZ Made Up & Co.", "the rest merged as before (a setting changed there only: theirs)");
const f0del = Object.assign({}, f0, { deleted: { at: "2026-12-09T11:00:00Z", why: "deleted" } });
out = merge3(base, { firmName: "x", sheetFormats: [f0del] }, { firmName: "y", sheetFormats: [f0, fb] });
ok(out.sheetFormats.find((f) => f.id === "sf0").deleted && out.sheetFormats.some((f) => f.id === "sfb"), "an item deleted on one side, untouched on the other: the later (the deletion) wins, the other's new one kept");
out = merge3(NOBASE, { sheetFormats: [fa] }, { sheetFormats: [fb] });
ok(out.sheetFormats.map((f) => f.id).sort().join() === "sfa,sfb", "no copy both had: the lists joined, not theirs only");
out = layoutKeep({ firmName: "here", sheetFormats: [fa] }, { firmName: "there", sheetFormats: [fb], payrollFormats: [{ id: "pb" }] });
ok(out.firmName === "here" && out.sheetFormats.length === 2 && out.payrollFormats.length === 1, "a change here with no base: kept whole, the layouts joined with theirs");
out = merge3(base, { other: [1, 2], sheetFormats: [f0] }, { other: [3], sheetFormats: [f0] });
ok(JSON.stringify(out.other) === "[1,2]", "other lists are merged as before (whole)");

console.log("4. the 24Q salary sheet's columns");
const grid = [["Employee Name", "PAN", "Gross", "TDS", "Net"], ["ZZ Person", "ABCPZ1234Z", 50000, 2500, 47500], ["ZZ Other", "BCDPZ2345Y", 30000, 0, 30000]];
const head = grid[0];
const firmRec = { aiColumns: {}, payrollFormats: [] };
AC.keepBoth({}, firmRec, "salary", head, { name: "PAN", tds: "Gross" }, "person", "someone");   // a firm "person" mapping (wrong on purpose)
const coRule = { payrollFormats: [PS.makeRule(head, "", { map: { name: "employeename", pan: "pan", gross: "gross", tds: "tds", net: "net" }, earn: [], ded: [] })] };
let r = await AC.salaryCols(grid, { co: coRule, firm: firmRec, PS, ai: async () => { throw new Error("no AI here"); } });
ok(r && r.cols.how === "saved" && r.cols.map.name === "Employee Name", "the client's own Payroll layout before the firm's person mapping (" + (r && r.cols.how) + ")");
const firm2 = { aiColumns: {}, payrollFormats: [] }, co1 = {}, co2 = {};
let calls = 0;
const ai = async () => { calls++; return { map: { name: "Employee Name", pan: "PAN", gross: "Gross", tds: "TDS", net: "Net" }, earn: [], ded: [] }; };
r = await AC.salaryCols(grid, { co: co1, firm: firm2, PS, ai });
ok(r && r.cols.how === "ai" && calls === 1 && Object.values(firm2.aiColumns)[0].checked === 1, "the AI's mapping kept for the client and the firm, checked");
r = await AC.salaryCols(grid, { co: co2, firm: firm2, PS, ai });
ok(r && calls === 1 && r.cols.map.tds === "TDS" && !Object.keys(co2.aiColumns || {}).length, "another client, the very headings: the firm's mapping, no AI, nothing copied onto it");
const many = {}; for (let i = 0; i < 320; i++) many["bank:h" + i] = { at: "2026-12-" + String(1 + (i % 9)).padStart(2, "0") + "T" + String(i % 24).padStart(2, "0") + ":00:00Z" };
ok(Object.keys(AC.capKept(many)).length === 300, "the firm keeps the 300 layouts used last");
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
