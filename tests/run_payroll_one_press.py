"""python3 tests/run_payroll_one_press.py - next-payroll-easy (the owner, 15-Dec-2026: "Can you make more arrangement that payroll
entries be posted easily"): ONE "Post <Month> to Tally" button and a step list FinCom runs itself, each step ticking green or
saying in one plain line what it is doing or what the person must do. On made-up books, a made-up month and a made-up Tally
payroll; FinCom's cloud, the night's payroll_now, the Tally computer's heartbeat, Update now, the bridge and Tally faked.
Every name and figure is invented.
  0. node: the duplicate guard (a payroll voucher in Tally naming an employee on the sheet, a journal to the payable naming
     one; FinCom's own and other months not), the words; prepare leaving those employees out (co.payrollLeftOut) and passing
     over Tally's entries for them, or included anyway; the night's builder making the month without them (and refusing as
     before without the choice); the month split one part per employee Tally refused
  1. the Tally computer offline when Post is pressed: said by its role (never a name), looked at again every few seconds,
     the press carries on by itself once it is back; Tally's latest employees and day book read first (Update now's own
     read), before anything is posted (an employee created in Tally meanwhile is then found)
  2. a month with a payroll voucher already in Tally for one employee (voucher 11): shown before the press, left out by
     the press ("... already has a payroll entry in Tally for Nov 2026 (voucher 11, ₹1,03,500): left out ..."), the others
     posted, Done for the month with Tally's voucher number and the totals, next month's sheet offered
  3. Include anyway: that employee posted with the others in one voucher
  4. Tally refusing two employees: the others posted in the same press; the two listed with Tally's exact words, the fix
     and their own Post now; each posted on its own once put right, nobody twice; then Done
Screenshots (1440x900, scale 2) of the step list mid-run and the done state: SHOTS (default the session's scratchpad) as
payeasy-*.png. ONEPRESS_PORT (8497)."""
import os, sys, json, subprocess, threading, functools, http.server, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("ONEPRESS_PORT") or 8497)
SHOTS = os.environ.get("SHOTS", "/tmp/claude-0/-home-user-testingtdsdesk/fc6433d8-fb2a-5779-8c56-1198c4462f3b/scratchpad")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# ---------------------------------------------------------------- the made-up month (November 2026)
EMP = [("E01", "Arun Mehta", 60000, 18500, 25000, 1800, 5000, 200, 0), ("E02", "Bina Rao", 24000, 7200, 12000, 1800, 0, 200, 0),
       ("E03", "Chetan Kumar", 13500, 4050, 6750, 1620, 0, 200, 0), ("E04", "Divya Shah", 28000, 8400, 14000, 1800, 1800, 200, 0),
       ("E05", "Esha Gupta", 13125, 3940, 6560, 1575, 0, 200, 0), ("E06", "Farid Khan", 22000, 6600, 11000, 1800, 0, 200, 0)]
NAMES = [e[1] for e in EMP]
def row(e):
    code, name, b, sa, hra, pf, tds, pt, gmc = e; g = b + sa + hra
    return {"name": name, "code": code, "month": "202611", "date": "2026-11-30", "gross": g, "tds": tds, "profTax": pt, "pf": pf, "esi": 0, "pfEr": pf, "esiEr": 0,
            "net": g - pf - tds - pt, "earn": {"Basic": b, "Special Allowance": sa, "HRA": hra}, "ded": {}, "otherDed": 0, "src": "manual"}
ROWS = [row(e) for e in EMP]
NET = lambda names: sum(r["net"] for r in ROWS if r["name"] in names)
HEADS = {"Basic Pay": ["Earnings for Employees", ""], "Special Allowance": ["Earnings for Employees", ""], "House Rent Allowance": ["Earnings for Employees", ""],
         "PF Employee 12%": ["Employees' Statutory Deductions", "PF Account (A/c No. 1)"], "Income Tax": ["Deductions from Employees", "Income Tax"],
         "Professional Tax": ["Deductions from Employees", "Professional Tax"]}
LEDGERS = {"Basic Pay": "Indirect Expenses", "Special Allowance": "Indirect Expenses", "House Rent Allowance": "Indirect Expenses", "Salary": "Indirect Expenses",
           "PF Employee 12%": "Duties & Taxes", "Income Tax": "Duties & Taxes", "Professional Tax": "Duties & Taxes", "Salary Payable": "Provisions"}
MAPPED = {"earn:Basic": "Basic Pay", "earn:Special Allowance": "Special Allowance", "earn:HRA": "House Rent Allowance", "pfEmp": "PF Employee 12%", "tds": "Income Tax",
          "pt": "Professional Tax", "net": "Salary Payable"}
# voucher 11: a payroll voucher typed in Tally for November, Arun Mehta's (earnings 1,03,500), not FinCom's
DUP = {"guid": "pv11", "no": "11", "day": "2026-11-30", "earn": [["Basic Pay", 60000], ["Special Allowance", 18500], ["House Rent Allowance", 25000]], "ded": [["PF Employee 12%", 1800]]}

print("== 0. the guard, the voucher without them, the night's builder, the split (node)")
NODE = r"""
import * as T from "../app/src/lib/payrollPost.js";
import * as J from "../server/_shared/dailyjournals.js";
import { booksOf, gstOf, nightInput } from "../server/assistant-night/nightinput.js";
import { gstRows, head, L, keepFiled } from "./daily2_books.mjs";
import { fpOf } from "../server/_shared/payrollleftout.js";
const [ROWS, HEADS, LEDGERS, MAPPED, DUP] = JSON.parse(process.argv[1]);
const heads = Object.fromEntries(Object.entries(HEADS).map(([n, [type, stat]]) => [n, { type, stat }]));
const al = [];
ROWS.forEach((r) => Object.keys(HEADS).forEach((h) => al.push({ guid: "pv1", day: "2026-10-31", head: h, employee: r.name, amt: /Earnings/.test(HEADS[h][0]) ? -1000 : 100 })));
DUP.earn.forEach(([h, a]) => al.push({ guid: DUP.guid, day: DUP.day, head: h, employee: "Arun  Mehta", amt: -a }));
DUP.ded.forEach(([h, a]) => al.push({ guid: DUP.guid, day: DUP.day, head: h, employee: "Arun  Mehta", amt: a }));
const pay = { heads, employees: ROWS.map((r, i) => ({ guid: "e" + i, name: r.name, group: false, gone: false, category: "" })), allocs: al, vouchers: { pv1: { day: "2026-10-31", type: "Payroll", no: "45" }, [DUP.guid]: { day: DUP.day, type: "Payroll", no: DUP.no } } };
const vouchers = [{ id: DUP.guid, date: "20261130", type: "Payroll", no: DUP.no, narr: "", ent: [["Basic Pay", -60000], ["Special Allowance", -18500], ["House Rent Allowance", -25000], ["Salary Payable", 102163], ["PF Employee 12%", 1800]].map(([l, a]) => ({ l, a })) },
  { id: "j7", date: "20261128", type: "Journal", no: "7", narr: "Salary Nov paid incl Divya Shah and staff", ent: [{ l: "Salary", a: -500000 }, { l: "Salary Payable", a: 500000 }] },
  { id: "own", date: "20261130", type: "Payroll", no: "12", narr: "TDSDesk:dc-tp-202611-c1-p1", ent: [{ l: "Basic Pay", a: -1 }, { l: "Salary Payable", a: 1 }] },
  { id: "oct", date: "20261031", type: "Journal", no: "3", narr: "Salary to Esha Gupta", ent: [{ l: "Salary", a: -1 }, { l: "Salary Payable", a: 1 }] }];
const books = { vouchers };
const out = {};
const nm = (p) => p.vouchers.flatMap((v) => v.employees.map((e) => e.name));
// "Divya" and "Divya Shah" both on the sheet: the longest name only
const rows2 = ROWS.concat([Object.assign({}, ROWS[1], { name: "Divya", code: "E09" })]);
out.dups = T.dupGuard({ ym: "202611", rows: rows2, pay, books, payable: "Salary Payable" });
out.words = out.dups.map((d) => T.dupWords(d, "202611"));
const co = { id: "c1", payrollLines: MAPPED, payrollLinesInfo: { method: "tally" }, payrollMethod: { value: "tally" } };
const base = { co, ym: "202611", rows: ROWS, date: "2026-11-30", pay, ledgers: Object.keys(LEDGERS), books: { vouchers: vouchers.slice(0, 1) } };
const lo = (o) => Object.assign({}, co, { payrollLeftOut: { "202611": o } });
const EMPS = ["Arun  Mehta"], FP = fpOf(vouchers[0]), FPJ = fpOf(vouchers[1]);
const p0 = T.prepare(base);
out.p0 = { n: p0.vouchers.length, problems: p0.problems };
const p1 = T.prepare(Object.assign({}, base, { co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: FP }], include: [] }) }));
out.p1 = { names: nm(p1), problems: p1.problems, net: p1.vouchers.reduce((s, v) => s + v.net, 0), leftOut: p1.leftOut.map((x) => x.name) };
const p2 = T.prepare(Object.assign({}, base, { co: lo({ out: [], include: [{ vid: DUP.guid, name: "Arun Mehta", emps: EMPS, fp: FP }] }) }));
out.p2 = { names: nm(p2), problems: p2.problems };
// a voucher carrying someone else too (not on the sheet): one person out never passes it over
const payZ = Object.assign({}, pay, { allocs: al.concat([{ guid: DUP.guid, day: DUP.day, head: "Basic Pay", employee: "Zed Other", amt: -1000 }]) });
const p3 = T.prepare(Object.assign({}, base, { pay: payZ, co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS.concat(["Zed Other"]), fp: FP }], include: [] }) }));
out.p3 = { n: p3.vouchers.length, problems: p3.problems.slice(0, 1) };
// a stale choice: voucher 11 gone from the books (deleted in Tally, read again): nobody left out
const p4 = T.prepare(Object.assign({}, base, { books: { vouchers: [] }, pay: Object.assign({}, pay, { allocs: al.filter((a) => a.guid !== DUP.guid) }), co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: FP }], include: [] }) }));
out.p4 = { names: nm(p4), leftOut: p4.leftOut.length };
// a journal as a left-out voucher (by hand, or an older record): never passed over, nobody left out
const p5 = T.prepare(Object.assign({}, base, { books: { vouchers: vouchers.slice(0, 2) }, co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: FP }, { name: "Divya Shah", vid: "j7", emps: ["Divya Shah"], fp: FPJ }], include: [] }) }));
out.p5 = { names: nm(p5), leftOut: p5.leftOut.map((x) => x.name) };
// two people in one voucher, both on the sheet: Include anyway for one is that one only
const al2 = al.concat(DUP.earn.map(([h, a]) => ({ guid: DUP.guid, day: DUP.day, head: h, employee: "Bina Rao", amt: -a })));
const pay2 = Object.assign({}, pay, { allocs: al2 });
out.dups2 = T.dupGuard({ ym: "202611", rows: ROWS, pay: pay2, books: { vouchers: vouchers.slice(0, 1) }, payable: "Salary Payable" }).map((d) => [d.name, d.emps.length]);
const both = ["Arun  Mehta", "Bina Rao"];
const p6 = T.prepare(Object.assign({}, base, { pay: pay2, co: lo({ out: [{ name: "Bina Rao", vid: DUP.guid, emps: both, fp: FP }], include: [{ vid: DUP.guid, name: "Arun Mehta", emps: both, fp: FP }] }) }));
out.p6 = { names: nm(p6), problems: p6.problems };
// (re-review S1) voucher 11 altered in Tally since the choice (Bina Rao added: its amounts moved): the choice ignored
const altered = Object.assign({}, vouchers[0], { ent: vouchers[0].ent.map((e) => (e.l === "Basic Pay" ? { l: e.l, a: e.a - 6000 } : e.l === "Salary Payable" ? { l: e.l, a: e.a + 6000 } : e)) });
const p7 = T.prepare(Object.assign({}, base, { pay: pay2, books: { vouchers: [altered] }, co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: FP }], include: [] }) }));
out.p7 = { n: p7.vouchers.length, leftOut: p7.leftOut.length, problems: p7.problems.slice(0, 1) };
// the same fingerprint but Tally's payroll read shows Bina Rao in it too: who it carries now decides, named
const p8 = T.prepare(Object.assign({}, base, { pay: pay2, co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: FP }], include: [] }) }));
out.p8 = { n: p8.vouchers.length, problems: p8.problems.slice(0, 1) };
// (S3) a voucher of type "Salary" paying earnings by employee: a payroll voucher for the guard and for prepare alike
const salT = Object.assign({}, vouchers[0], { type: "Salary" }), paySal = Object.assign({}, pay, { vouchers: Object.assign({}, pay.vouchers, { [DUP.guid]: { day: DUP.day, type: "Salary", no: DUP.no } }) });
out.dupsSal = T.dupGuard({ ym: "202611", rows: ROWS, pay: paySal, books: { vouchers: [salT] }, payable: "Salary Payable" }).map((d) => [d.name, d.kind]);
const p9 = T.prepare(Object.assign({}, base, { pay: paySal, books: { vouchers: [salT] }, co: lo({ out: [{ name: "Arun Mehta", vid: DUP.guid, emps: EMPS, fp: fpOf(salT) }], include: [] }) }));
out.p9 = { names: nm(p9), problems: p9.problems };
// the month split one part per employee Tally refused
const clean = Object.assign({}, base, { books: { vouchers: [] }, pay: Object.assign({}, pay, { allocs: al.filter((a) => a.guid !== DUP.guid) }) });
const full = T.prepare(clean);
const sp = T.splitMonth(clean, full, ["Bina Rao", "Chetan Kumar"], { each: true });
out.split = sp.why ? { why: sp.why } : { part: sp.part.map((v) => [v.id, v.employees.length, v.narration]), rest: sp.rest.map((v) => [v.id, v.employees.map((e) => e.name), v.narration]),
  sum: Math.round((sp.part.concat(sp.rest).reduce((s, v) => s + v.net, 0) - full.vouchers.reduce((s, v) => s + v.net, 0)) * 100) };
// the night's builder (server/_shared/dailyjournals.js tallyOne), on made-up books with a hand entry for Rohan: a journal
// ("p0") or a payroll voucher ("pv"), carrying Rohan (and Zed Other, not on the sheet, when told)
const sheet = [{ name: "Rohan Madeup", month: "202610", date: "2026-10-31", gross: 50000, tds: 2500, profTax: 200, net: 47300, src: "manual" },
  { name: "Asha Verma", month: "202610", date: "2026-10-31", gross: 30000, tds: 0, profTax: 200, net: 29800, src: "manual" }];
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions" };
const input = (c, vt, amt) => { amt = amt || 50000; const rw = gstRows({ ym: "202610", filed: "", extraLedgers: PL, items: [{ key: "salary", item: "", ord: 0, data: sheet, deleted: false }] });
  Object.assign(rw.co, c); const g = vt && vt !== "Journal" ? "pv" : "p0"; rw.heads.push(head(g, "2026-10-31", vt || "Journal", "")); rw.lines.push(L(g, "Salary", -amt), L(g, "Salary Payable", amt));
  keepFiled(rw, "20261123"); const b = booksOf(rw), gst = gstOf(rw, b, "20261123");
  return nightInput(rw, b, { today: "20261123", bankRecs: [], inboxRecs: [], entryRecs: [], twob: [], gst, prior: [], jobs: {}, draftRecs: [], payHeads: [] }); };
const NFP = fpOf({ ent: [{ a: -50000 }, { a: 50000 }] }), NFP2 = fpOf({ ent: [{ a: -56000 }, { a: 56000 }] });
const T0 = { payrollMethod: { value: "tally" } }, LO = (o) => Object.assign({}, T0, { payrollLeftOut: { "202610": o } });
const kind = (r) => [r.kind, r.entry ? r.entry.voucher.n : null, r.entry ? r.entry.voucher.gross : null];
out.night = {
  before: [J.payrollNow("202610", input(T0)).kind, J.payrollNow("202610", input(T0)).words],
  journalOut: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "p0", emps: ["Rohan Madeup"], fp: NFP }] })))),
  journalNotIt: kind(J.payrollNow("202610", input(LO({ include: [{ vid: "p0", journal: true, fp: NFP }] })))),
  pvOut: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup"], fp: NFP }] }), "Payroll"))),
  pvOther: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup", "Zed Other"], fp: NFP }] }), "Payroll"))),
  pvAltered: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup"], fp: NFP }] }), "Payroll", 56000))),
  pvAlteredMatch: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup"], fp: NFP2 }] }), "Payroll", 56000))),
  salaryType: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup"], fp: NFP }] }), "Salary"))),
  journalAltered: kind(J.payrollNow("202610", input(LO({ include: [{ vid: "p0", journal: true, fp: NFP }] }), "Journal", 56000))),
  pvStale: kind(J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "gone", emps: ["Rohan Madeup"], fp: NFP }] }), "Payroll"))),
  none: J.payrollNow("202610", input(LO({ out: [{ name: "Rohan Madeup", vid: "pv", emps: ["Rohan Madeup", "Asha Verma"], fp: NFP }, { name: "Asha Verma", vid: "pv", emps: ["Rohan Madeup", "Asha Verma"], fp: NFP }] }), "Payroll")).kind,
};
process.stdout.write(JSON.stringify(out));
"""
r = subprocess.run(["node", "--input-type=module", "-e", NODE, json.dumps([ROWS, HEADS, LEDGERS, MAPPED, DUP])], cwd=HERE, capture_output=True, text=True)
if r.returncode: print(r.stderr[-3000:])
N = json.loads(r.stdout or "{}")
d = N.get("dups", [])
ok(len(d) == 2 and d[0]["name"] == "Arun Mehta" and d[0]["vid"] == "pv11" and d[0]["no"] == "11" and d[0]["amount"] == 103500 and d[0]["kind"] == "payroll" and d[0]["emps"] == ["Arun  Mehta"],
   "a payroll voucher in Tally (voucher 11) naming an employee on the sheet (its name spaced otherwise): found, with his earnings and everyone it carries (%s)" % d[:1])
ok(len(d) == 2 and d[1]["kind"] == "journal" and d[1]["vid"] == "j7" and d[1]["names"] == ["Divya Shah"] and d[1]["amount"] == 500000 and "name" not in d[1],
   "a salary journal naming “Divya Shah” (“Divya” also on the sheet): the longest name only, as a question, nobody left out by it (%s)" % d[1:])
ok(not any(x["vid"] in ("own", "oct") for x in d), "FinCom's own voucher (TDSDesk:) and another month's journal: not")
ok(N.get("words", [""])[0] == "Arun Mehta already has a payroll entry in Tally for Nov 2026 (voucher 11, ₹1,03,500)", "said plainly (%s)" % N.get("words", [""])[0])
ok(len(N.get("words", [])) == 2 and N["words"][1] == "Tally has a salary journal for Nov 2026 (journal 7, ₹5,00,000) naming Divya Shah. Is this month’s salary already in it?", "the journal asked plainly (%s)" % N.get("words", ["", ""])[1:])
ok(N["p0"]["n"] == 0 and "Tally already has a payroll entry for Nov 2026 that FinCom did not post" in N["p0"]["problems"][0], "no choice made: nothing built, the month in Tally said (as before)")
ok(N["p1"]["names"] == NAMES[1:] and not N["p1"]["problems"] and N["p1"]["leftOut"] == ["Arun Mehta"] and round(N["p1"]["net"], 2) == NET(NAMES[1:]), "left out: the voucher without Arun Mehta, nothing in the way, the others' net (%s)" % N["p1"])
ok(N["p2"]["names"] == NAMES and not N["p2"]["problems"], "included anyway: everyone in the voucher, Tally's voucher 11 no reason to stop (%s)" % N["p2"])
ok(N["p3"]["n"] == 0 and "also carries Zed Other" in (N["p3"]["problems"] or [""])[0], "voucher 11 carrying someone else too: never passed over; the month stops, the other person named (%s)" % N["p3"])
ok(N["p7"]["n"] == 0 and N["p7"]["leftOut"] == 0, "S1: voucher 11 altered in Tally since the choice: the choice ignored, nothing passed over (%s)" % N["p7"])
ok(N["p8"]["n"] == 0 and "also carries Bina Rao" in (N["p8"]["problems"] or [""])[0], "S1: Tally's payroll read shows Bina Rao in voucher 11 now: not passed over, Bina named (%s)" % N["p8"])
ok(N["dupsSal"] == [["Arun Mehta", "payroll"]] and N["p9"]["names"] == NAMES[1:] and not N["p9"]["problems"], "S3: a “Salary”-typed voucher paying earnings: the guard and prepare agree (%s %s)" % (N["dupsSal"], N["p9"]))
ok(N["p4"]["names"] == NAMES and N["p4"]["leftOut"] == 0, "a stale choice (voucher 11 no longer in the books): ignored, nobody left out (%s)" % N["p4"])
ok("Divya Shah" in N["p5"]["names"] and N["p5"]["leftOut"] == ["Arun Mehta"], "a journal recorded as a reason to leave someone out: ignored (%s)" % N["p5"])
ok(sorted(N["dups2"]) == [["Arun Mehta", 2], ["Bina Rao", 2]], "two people in voucher 11, both on the sheet: each found, the voucher's two people with each (%s)" % N["dups2"])
ok("Arun Mehta" in N["p6"]["names"] and "Bina Rao" not in N["p6"]["names"] and not N["p6"]["problems"], "Include anyway for one person: that one posted, the other still left out (%s)" % N["p6"])
sp = N.get("split", {})
ok(sp.get("part") and sp["part"][0][0].endswith("-p1") and sp["part"][0][1] == 4 and "part 1 of 3" in sp["part"][0][2], "Tally refused 2: the 4 others part 1 of 3 (%s)" % sp.get("part"))
ok(sp.get("rest") and [x[1] for x in sp["rest"]] == [["Bina Rao"], ["Chetan Kumar"]] and sp["rest"][0][0].endswith("-p2") and sp["rest"][1][0].endswith("-p3") and "part 3 of 3" in sp["rest"][1][2] and sp["sum"] == 0,
   "each refused employee a part of their own (p2, p3), the parts adding up to the month (%s)" % sp.get("rest"))
nt = N.get("night", {})
ok(nt.get("before", [""])[0] == "you" and "booked" in nt["before"][1], "the night's builder, a hand entry for one employee and no choice: Needs you, as before (%s)" % nt.get("before"))
ok(nt.get("journalOut", [""])[0] == "you", "a journal recorded as left out: still Needs you, nobody booked twice (%s)" % nt.get("journalOut"))
ok(nt.get("journalNotIt") == ["made", 2, 80000], "the person said the journal is not this month's salary: the month made with everyone (%s)" % nt.get("journalNotIt"))
ok(nt.get("pvOut") == ["made", 1, 30000], "a payroll voucher carrying only Rohan, Rohan left out: the month made without him (%s)" % nt.get("pvOut"))
ok(nt.get("pvOther", [""])[0] == "you", "a payroll voucher carrying Rohan and someone else: never passed over, Needs you (%s)" % nt.get("pvOther"))
ok(nt.get("pvAltered", [""])[0] == "you", "S1 (night): the voucher altered since the choice (another amount): not passed over, Needs you (%s)" % nt.get("pvAltered"))
ok(nt.get("pvAlteredMatch") == ["made", 1, 30000], "the choice made again on the altered voucher: honoured (%s)" % nt.get("pvAlteredMatch"))
ok(nt.get("salaryType") == ["made", 1, 30000], "S3 (night): a “Salary”-typed voucher: a payroll voucher, Rohan left out (%s)" % nt.get("salaryType"))
ok(nt.get("journalAltered", [""])[0] == "you", "a journal answered “not this month's salary”, altered since: asked again, Needs you (%s)" % nt.get("journalAltered"))
ok(nt.get("pvStale", [""])[0] == "you", "a left-out choice naming a voucher no longer in the books: ignored (%s)" % nt.get("pvStale"))
ok(nt.get("none") == "none", "everyone left out: nothing to make")

print("== 0b. (readwait) the read waited for is THIS company's: the bridge's whole cycle (updating) left out (node)")
RW = r"""
import * as R from "../app/src/lib/payrollRun.js";
const mk = (o) => { let t = 0, l = { state: "open", read: "2026-12-15T09:00:00Z", reading: false }, said = [];
  const g = { tallyLine: () => l, tallyUpdateNow: () => { l = Object.assign({}, l, { reading: true }); },
    LK: { cloudFresh: async () => {} }, reread: async () => ({ ok: true, employees: [{}, {}] }), now: () => t,
    pause: async (ms) => { t += ms; if (o.moveAt != null && t >= o.moveAt) l = Object.assign({}, l, { read: "2026-12-15T09:30:00Z" }); } };
  return { g, said, run: () => R.readLatest({ id: "c1", name: "Sample Works" }, { say: (w) => said.push(w), label: "November 2026", maxMs: o.maxMs, stop: o.stop }, g).then((r) => Object.assign(r, { t })) }; };
const out = {};
let m = mk({ moveAt: 9000 }); out.moved = await m.run();
m = mk({}); out.never = await m.run();
let n = 0; m = mk({ stop: () => ++n > 2 }); out.stop = await m.run();
// next-auto-finish (B): the one press never waits for Tally's read: a few seconds at most, then the books as last read
const T0 = Date.parse("2026-12-16T10:00:00Z");
const q = (read) => { let t = 0; const l = { state: "open", read, reading: false }, g = { tallyLine: () => l, tallyUpdateNow: () => {}, LK: { cloudFresh: async () => {} }, reread: async () => ({ ok: true, employees: [{}] }), now: () => T0 + t, pause: async (ms) => { t += ms; } };
  return R.readLatest({ id: "c1" }, { label: "November 2026", maxMs: R.QUICK_MS, quick: true }, g).then((r) => Object.assign(r, { t })); };
out.quickOld = await q("2026-12-15T09:00:00Z"); out.quickToday = await q(new Date(T0 - 3600e3 - 60e3).toISOString());
out.when = [R.readWhen("", T0), R.readWhen(new Date(T0 - 60e3).toISOString(), T0).old, R.readWhen(new Date(T0 - 2 * 3600e3).toISOString(), T0).old,
  R.readWhen(new Date(T0 - 600e3).toISOString(), T0, T0 - 60e3).before, R.readWhen("2026-12-15T20:00:00Z", Date.parse("2026-12-16T02:00:00Z")).words];
process.stdout.write(JSON.stringify(out));
"""
r = subprocess.run(["node", "--input-type=module", "-e", RW], cwd=HERE, capture_output=True, text=True)
if r.returncode: print(r.stderr[-3000:])
RWN = json.loads(r.stdout or "{}")
mv = RWN.get("moved", {})
ok(mv.get("ok") and not mv.get("late") and mv.get("t") == 9000 and "2 employees" in mv.get("words", ""),
   "the bridge still busy (reading stays on) but this company's last read is newer: done at once, no 3-minute wait (%s)" % mv)
nv = RWN.get("never", {})
ok(nv.get("ok") and nv.get("late") and nv.get("t") >= 180000 and "Tally took" not in nv.get("words", "") and nv.get("words", "").startswith("FinCom Bridge was still busy after 3 minutes (it reads every company open on that computer)") and "(2 employees in Tally’s payroll)" in nv.get("words", ""),
   "this company not read in 3 minutes: said without blaming Tally, FinCom goes on with the books as last read (%s)" % nv.get("words"))
ok(RWN.get("stop", {}).get("stopped") is True, "Stop while waiting: still stops (%s)" % RWN.get("stop"))
qo, qt = RWN.get("quickOld", {}), RWN.get("quickToday", {})
ok(qo.get("ok") and qo.get("late") and qo.get("old") and qo.get("t") <= 6000 and "Checked and posted on the books as last read (on 15-Dec-2026 at 14:30 IST" in qo.get("words", "") and "read over an hour ago" in qo.get("words", ""),
   "B: the press waits at most 6 s for Tally's read, then goes on with the books as last read; older than today said plainly (%s, %s ms)" % (qo.get("words"), qo.get("t")))
ok(qt.get("late") and qt.get("old") and "(today at 14:29 IST" in qt.get("words", "") and "over an hour ago" in qt.get("words", ""), "B: books read an hour ago today: said with the time in IST, and that they are over an hour old (%s)" % qt.get("words"))
ok(RWN.get("when") == [{"words": "", "old": True}, False, True, True, "today at 01:30 IST"], "B: readWhen: no time: old; a minute ago: fresh; two hours: old; before the month's last send: said; India time, not the computer's (%s)" % RWN.get("when"))

# ---------------------------------------------------------------- the browser
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const [L] = JSON.parse(process.argv[1]);
process.stdout.write(JSON.stringify({ books: booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: L })) }));
"""
DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS, json.dumps([LEDGERS])], cwd=HERE, capture_output=True, text=True, check=True).stdout)
DATA.update({"heads": HEADS, "emps": NAMES, "rows": ROWS, "mapped": MAPPED, "dup": DUP})
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the made-up company on step 3: the month kept, the matching saved; FinCom's cloud, the night's payroll_now (the month made
# from the cloud's copy of the client, its left-out employees too), the Tally computer's heartbeat (F.line), Update now
# (F.onRead: what Tally has once read), the posting bridge and Tally's answers (F.refuse: the employees Tally refuses)
SEED = """([data, o]) => { S.firm.firmName = "Sample & Co"; o = o || {};
  const co = newCompany({name: "Sample Works Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  co.payrollLines = JSON.parse(JSON.stringify(data.mapped)); co.payrollLinesInfo = {method: "tally", employer: false, out: [], by: "Made-up Person", at: "2026-12-01T00:00:00Z"};
  co.payrollMethod = {value: "tally", by: "Made-up Person", at: "2026-12-01T00:00:00Z"}; co.payrollPayable = "Salary Payable";
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  const b = JSON.parse(JSON.stringify(data.books)); b.cid = "c1"; b.salary = JSON.parse(JSON.stringify(data.rows));
  const al = [], H = Object.keys(data.heads), emps = data.emps.filter((n) => !(o.notYet || []).includes(n));
  data.emps.forEach((n) => H.forEach((h) => al.push({guid: "pv1", day: "2026-10-31", head: h, employee: n, amt: /Earnings/.test(data.heads[h][0]) ? -1000 : 100})));
  b.payroll = {book: "b1", at: "", employees: emps.map((name, i) => ({guid: "e" + i, name, parent: "Staff", category: "Primary Cost Category", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: Object.fromEntries(H.map((h) => [h, {type: data.heads[h][0], stat: data.heads[h][1], it: ""}])), allocs: al, pays: [], vouchers: {pv1: {alter: 1, day: "2026-10-31", type: "Payroll", no: "45"}}};
  S.books = b; if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; }
  window.__dup = () => { const d = data.dup, p = S.books.payroll; d.earn.forEach(([h, a]) => p.allocs.push({guid: d.guid, day: d.day, head: h, employee: "Arun Mehta", amt: -a}));
    d.ded.forEach(([h, a]) => p.allocs.push({guid: d.guid, day: d.day, head: h, employee: "Arun Mehta", amt: a})); p.vouchers[d.guid] = {alter: 1, day: d.day, type: "Payroll", no: d.no};
    S.books.vouchers = (S.books.vouchers || []).concat([{id: d.guid, date: "20261130", type: "Payroll", no: d.no, narr: "", cancel: false, opt: false, ent: [{l: "Basic Pay", a: -103500}, {l: "Salary Payable", a: 102163}, {l: "PF Employee 12%", a: 1800}]}]); };
  if (o.dup) window.__dup();
  // Bina Rao in voucher 11 too (two people on the sheet in one voucher)
  if (o.dup2) { const d = data.dup, p = S.books.payroll; d.earn.forEach(([h, a]) => p.allocs.push({guid: d.guid, day: d.day, head: h, employee: "Bina Rao", amt: -a / 4})); }
  // a salary journal to the payable naming Divya Shah (it may carry everyone's salary)
  if (o.journal) S.books.vouchers = (S.books.vouchers || []).concat([{id: "j7", date: "20261128", type: "Journal", no: "7", narr: "Salary Nov paid incl Divya Shah and staff", cancel: false, opt: false, ent: [{l: "Salary", a: -500000}, {l: "Salary Payable", a: 500000}]}]);
  window.__f = {posts: [], rpc: [], entry: null, toasts: [], fn: [], items: {}, bridge: {version: "2.5.30", caps: ["payrollEmployees"]}, vno: 100, cloudCo: null, pushes: 0,
    order: [], line: {state: "open", read: "2026-12-15T09:00:00Z", reading: false}, updates: 0, fresh: 0, into: 0, onRead: null, refuse: [], readMs: 1200};
  window.cloudPushNow = async () => { const F = window.__f; F.pushes++; F.cloudCo = JSON.parse(JSON.stringify(S.companies.c1)); };
  const LED = Object.keys(b.under || {});
  Cloud.on = () => true;
  Cloud.api = async (path, o2) => { path = String(path); const F = window.__f;
    if (path.startsWith("night_entries")) return F.entry ? [F.entry] : [];
    const jsonb = (v) => Array.isArray(v) ? v.map(jsonb) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort((a, c) => a.length - c.length || (a < c ? -1 : a > c ? 1 : 0)).map((k) => [k, jsonb(v[k])])) : v;
    if (path.startsWith("clients?")) return F.cloudCo ? [{data: jsonb(JSON.parse(JSON.stringify(F.cloudCo)))}] : [];
    if (path.startsWith("client_book_items")) return Object.values(F.items).map((d) => ({item: "#" + d.id, data: JSON.parse(JSON.stringify(d)), updated_at: new Date().toISOString(), deleted: false}));
    if (path.startsWith("rpc/")) { const fn = path.slice(4); F.rpc.push(fn);
      if (fn === "save_book_items") { ((o2 && o2.body && o2.body.p_items) || []).forEach((it) => { if (it.k === "asstEntries") F.items[it.d.id] = JSON.parse(JSON.stringify(it.d)); }); return {ok: true, items: []}; }
      if (fn === "entry_claim") F.entry = Object.assign({}, F.entry, {state: "approving", updated_at: new Date().toISOString()});
      if (fn === "entry_release") F.entry = Object.assign({}, F.entry, {state: "ready"});
      if (fn === "entry_approved") F.entry = Object.assign({}, F.entry, {state: "approved"});
      return {ok: true}; }
    // Tally's copy of the month in FinCom's cloud (the retire route): F.dayAt, when that day was read
    if (path.startsWith("tally_days")) return F.dayAt ? [{day: "2026-11-30", at: F.dayAt}] : [];
    if (path.startsWith("tally_vouchers")) return F.tvouchers || [];
    return []; };
  // the night's builder, as the cloud runs it: the month from the cloud's copy of the client (its left-out employees out)
  Cloud.fn = async (name, body) => { const F = window.__f; F.fn.push(JSON.parse(JSON.stringify(body || {})));
    if (name === "assistant-night" && body.action === "payroll_now") {
      const c = F.cloudCo || {}, lo = (((c.payrollLeftOut || {})[body.ym] || {}).out || []).map((x) => x.name);
      const rs = S.books.salary.filter((r) => r.month === body.ym && !lo.includes(r.name)), R = (x) => Math.round(x * 100) / 100, sum = (k) => R(rs.reduce((s, r) => s + R(Number(r[k]) || 0), 0));
      if (F.entry && F.entry.state === "approved") return {kind: "already", id: F.entry.id, state: "approved"};
      F.entry = {id: "00000000-0000-4000-8000-000000000977", client_id: "c1", source: "payroll", dedupe: "payroll:" + body.ym, work_ref: "", state: "ready", updated_at: new Date().toISOString(), why: "Payroll Nov 2026", reason: "Payroll", evidence: [], checks: [],
        voucher: {type: "Payroll", kind: "tallyPayroll", date: "20261130", no: "", party: "Salary Payable", period: body.ym, book: "", lines: [], n: rs.length, gross: sum("gross"), net: sum("net"),
          ded: {tds: sum("tds"), pt: sum("profTax"), pf: sum("pf"), esi: sum("esi"), other: sum("otherDed")}, narration: "Salary for Nov 2026 as per the salary sheet (" + rs.length + " employees)"}};
      return {kind: "made", id: F.entry.id, state: "ready"}; }
    return {}; };
  window.saveBooks = async () => ({ok: true});
  window.loadRegisters = async () => {};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.pane.devices = TCloud.pane.devices || [];
  TCloud.postThrough = () => window.__f.bridge ? {version: window.__f.bridge.version, computer: "MADEUP-PC", user: "madeup.login", id: "go-abc123", caps: window.__f.bridge.caps} : null;
  CloudTally.call = async () => ({ok: true, via: "cloud", ledgers: LED.map((n) => ({name: n, group: (b.under || {})[n] || ""}))});
  window.tallyVia = () => "bridge";
  // the Tally computer's heartbeat as FinCom keeps it, and Update now (Tally reads, then its latest is in FinCom's cloud)
  window.tallyLine = () => { const l = window.__f.line; return l ? Object.assign({computer: "MADEUP-PC", far: false}, l) : null; };
  // F.busy: the bridge's whole cycle goes on (other companies open, the day book, the upload): its updating flag (reading)
  // stays on although this company's ledgers were read (read moves)
  window.tallyUpdateNow = (cid) => { const F = window.__f; F.updates++; F.order.push("update"); F.line = Object.assign({}, F.line, {reading: true});
    setTimeout(() => { F.line = Object.assign({}, F.line, {reading: !!F.busy, read: new Date().toISOString()}); if (F.onRead) { F.onRead(); F.onRead = null; } }, F.readMs); };
  LK.cloudFresh = async () => { window.__f.fresh++; window.__f.order.push("fresh"); };
  Payroll.into = async (x) => { window.__f.into++; window.__f.order.push("employees"); x.payroll = JSON.parse(JSON.stringify(S.books.payroll)); };
  Bridge.post = async (pl) => { const F = window.__f; F.posts.push(JSON.parse(JSON.stringify(pl))); F.order.push("post"); await new Promise((r) => setTimeout(r, 150));
    // F.leave: the person leaves the page while this posting is on its way
    if (F.leave) { F.leave = false; S.booksTab = "sales"; render(); await new Promise((r) => setTimeout(r, 100)); }
    if ((pl.masters || []).length) return {ok: true, company: pl.company, results: pl.masters.map((m) => ({id: m.id, ok: true, created: 1, word: "Created in Tally"}))};
    const vs = (pl.vouchers || []).map((v) => { const names = (v.xml.match(/<EMPLOYEENAME>([^<]*)<\\/EMPLOYEENAME>/g) || []).map((x) => x.replace(/<\\/?EMPLOYEENAME>/g, "")), bad = names.filter((n) => F.refuse.includes(n));
      if (!bad.length) return {id: v.id, ok: true, created: 1, vchId: String(++F.vno), word: "In Tally (verified)"};
      // (F.unclean: an older bridge's refusal with no clean flag: Tally's line errors counted as errors, nothing excepted)
      const m = "Tally's reply: created 0 of 1, " + (F.unclean ? "errors " : "exceptions ") + bad.length + ": " + bad.map((n) => "Cost Centre '" + n + "' does not exist!").join(" | ");
      return Object.assign({id: v.id, ok: false, state: "unknown", created: 0, refusedByTally: !F.unclean, reason: m, message: m}, F.unclean ? {errors: bad.length, exceptions: 0} : {exceptions: bad.length}); });
    return {ok: true, company: pl.company, results: vs}; };
  const t0 = window.toast; window.toast = (m) => { window.__f.toasts.push(String(m)); try { t0 && t0(m); } catch (e) {} };
  window.postToProblem = () => ""; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true;
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return LED.length; }"""
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def shot(pg, name, sel="[data-step=post]"):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count(): pg.evaluate("(s) => document.querySelector(s).scrollIntoView({block: 'start'})", sel); pg.evaluate("() => window.scrollBy(0, -90)")
    pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(SHOTS, "payeasy-%s.png" % name))
def txt(pg, sel): return pg.inner_text(sel) if pg.locator(sel).count() else ""
def F(pg, k): return pg.evaluate("(k) => window.__f[k]", k)
def runst(pg): return pg.evaluate("() => Object.fromEntries(Array.from(document.querySelectorAll('[data-run-step]')).map((x) => [x.getAttribute('data-run-step'), x.getAttribute('data-state')]))")
def emps_of(post): return [m for v in post.get("vouchers", []) for m in re.findall(r"<EMPLOYEENAME>([^<]*)</EMPLOYEENAME>", v.get("xml", ""))]
def posted_names(pg): return [n for x in F(pg, "posts") for n in emps_of(x)]
def open_month(pg, o):
    pg.evaluate("() => { S.booksTab = 'sales'; render(); return true; }"); settle(pg, 200)
    ok(pg.evaluate(SEED, [DATA, o]) > 0, "the made-up company on step 3 (%s)" % json.dumps(o)); pg.wait_for_selector("[data-step=post]", timeout=15000); settle(pg, 600)
GATE = "() => { window.postToProblem = () => ''; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true; return true; }"
def press(pg):
    pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_timeout(200)
def wait_run(pg, t=40000):
    pg.wait_for_function("() => { const r = document.querySelector('[data-run]'); return !document.querySelector('[data-busy]') && (!r || r.getAttribute('data-run') !== 'going'); }", timeout=t); settle(pg, 700)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.30.exe", "version": "2.5.30", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)

        print("== 1. the Tally computer offline, then back: the press carries on by itself; Tally's latest read first")
        open_month(pg, {"notYet": ["Farid Khan"]})
        ok(txt(pg, "[data-approve]") == "Post November to Tally" and pg.locator("[data-run]").count() == 1 and pg.locator("[data-fix-choice]").count() == 0, "ONE button, “Post November to Tally”, and the step list; no option cards (%s)" % txt(pg, "[data-approve]"))
        ok(pg.locator("[data-post-journal]").count() == 1 and pg.locator("[data-post-journal].linkbtn").count() == 1, "“Post as a journal instead”: a small link")
        ok("Farid Khan" in txt(pg, "[data-tally-lacks]") and "Farid Khan" in (pg.text_content("[data-run-step=checks]") or ""), "before the press: Farid Khan not in Tally's payroll yet, said (%s)" % txt(pg, "[data-tally-lacks]")[:140])
        pg.evaluate("() => { window.__f.line = {state: 'offline', read: '2026-12-15T09:00:00Z', reading: false}; window.__f.onRead = () => { S.books.payroll.employees.push({guid: 'e9', name: 'Farid Khan', parent: 'Staff', category: 'Primary Cost Category', group: false, gone: false}); }; render(); return true; }"); settle(pg, 300)
        ok(runst(pg).get("computer") == "wait" and "The Tally computer is offline" in txt(pg, "[data-run-step=computer]") and not pg.locator("[data-approve]").is_disabled(),
           "offline before the press: said, and Post can still be pressed (%s)" % txt(pg, "[data-run-step=computer]")[:120])
        press(pg); pg.wait_for_timeout(4000)
        cw = txt(pg, "[data-run-step=computer]")
        ok(runst(pg).get("computer") == "wait" and "The Tally computer is offline" in cw and "carries on by itself" in cw and not F(pg, "posts") and F(pg, "updates") == 0,
           "pressed while offline: “The Tally computer is offline…”, waiting, nothing asked or posted (%s)" % cw[:160])
        ok("MADEUP" not in txt(pg, "[data-step=post]") and "madeup.login" not in txt(pg, "[data-step=post]"), "the computer by its role only: no name, no login")
        ok(pg.locator("[data-run-stop]").count() == 1, "Stop waiting offered while it waits")
        shot(pg, "waiting")
        pg.evaluate("() => { window.__f.line = Object.assign({}, window.__f.line, {state: 'closed'}); return true; }"); pg.wait_for_timeout(3500)
        ok("Tally is not open on the Tally computer" in txt(pg, "[data-run-step=computer]"), "back on, Tally closed: said so (%s)" % txt(pg, "[data-run-step=computer]")[:120])
        pg.evaluate("() => { window.__f.line = Object.assign({}, window.__f.line, {state: 'open'}); return true; }")
        pg.wait_for_function("() => { const x = document.querySelector('[data-run-step=read]'); return x && x.getAttribute('data-state') === 'now'; }", timeout=10000)
        ok(runst(pg).get("computer") == "done", "Tally open again: the computer step ticks green by itself")
        shot(pg, "reading")
        wait_run(pg)
        o = F(pg, "order")
        ok(o[:3] == ["update", "fresh", "employees"] and "post" in o and o.index("post") > o.index("employees"), "Tally's latest asked (Update now), brought in, employees read again: all before posting (%s)" % o)
        pn = posted_names(pg)
        ok(sorted(pn) == sorted(NAMES) and len(F(pg, "posts")) == 1, "one voucher, all 6 posted, Farid Khan (created in Tally meanwhile) found by the read first (%s)" % pn)
        ok(all(v == "done" for v in runst(pg).values()) or runst(pg) == {}, "every step green (%s)" % runst(pg))
        dn = txt(pg, "[data-done-for]")
        ok(dn.startswith("Done for Nov 2026") and "101" in dn, "Done for Nov 2026, with Tally's voucher number (%s)" % dn)

        print("== 2. a payroll voucher in Tally already for one employee: left out, the others posted")
        open_month(pg, {"dup": True})
        ok(pg.locator("[data-dup='Arun Mehta']").count() == 1 and "voucher 11, ₹1,03,500" in txt(pg, "[data-dup='Arun Mehta']") and pg.locator("[data-include='Arun Mehta']").count() == 1,
           "before the press: Arun Mehta's voucher 11 shown, to be left out, with Include anyway (%s)" % txt(pg, "[data-dup='Arun Mehta']"))
        ok(not pg.locator("[data-approve]").is_disabled() and "did not post" not in txt(pg, "[data-step=post]"), "nothing holds the press back")
        press(pg); pg.wait_for_timeout(600); shot(pg, "midrun"); wait_run(pg)
        tw = txt(pg, "[data-run-step=twice]")
        ok("Arun Mehta already has a payroll entry in Tally for Nov 2026 (voucher 11, ₹1,03,500): left out so their salary is not booked twice." in tw, "said plainly in the step (%s)" % tw[:200])
        pn = posted_names(pg)
        ok(sorted(pn) == sorted(NAMES[1:]), "the other 5 posted, Arun Mehta not (%s)" % pn)
        lo = pg.evaluate("() => S.companies.c1.payrollLeftOut")
        ok(lo and lo["202611"]["out"][0]["name"] == "Arun Mehta" and lo["202611"]["out"][0]["vid"] == "pv11" and ((F(pg, "cloudCo") or {}).get("payrollLeftOut") or {}).get("202611"),
           "kept on the client and in FinCom's cloud before the entry was made (%s)" % lo)
        ok(F(pg, "entry")["voucher"]["n"] == 5 and F(pg, "entry")["state"] == "approved", "the month's entry made for the 5, approved")
        dt = txt(pg, "[data-posted]")
        ok("Done for Nov 2026 · Tally voucher 101" in dt and "5 employees" in txt(pg, "[data-done-totals]") and "net ₹" in txt(pg, "[data-done-totals]"), "Done for Nov 2026, voucher 101, the totals (%s)" % dt.replace("\n", " | ")[:200])
        ok("left out so their salary is not booked twice" in txt(pg, "[data-done-left-out]"), "the left-out employee said on the done state too")
        ok(pg.locator("[data-next-month-go]").count() == 1 and "December 2026" in txt(pg, "[data-next-month-go]"), "next month's sheet offered (%s)" % txt(pg, "[data-next-month-go]"))
        shot(pg, "done")
        pg.click("[data-next-month-go]"); settle(pg, 500)
        ok(pg.get_attribute("[data-sheet-month] input", "value") == "2026-12" and pg.locator("[data-sheet-in]").count() >= 1, "Next: December's sheet, step 1 (%s)" % pg.get_attribute("[data-sheet-month] input", "value"))

        print("== 3. Include anyway: posted with the others")
        open_month(pg, {"dup": True})
        pg.click("[data-include='Arun Mehta']"); settle(pg, 300)
        ok(pg.locator("[data-leave-out='Arun Mehta']").count() == 1 and "included anyway" in txt(pg, "[data-dup='Arun Mehta']"), "included anyway, with Leave out to undo (%s)" % txt(pg, "[data-dup='Arun Mehta']"))
        press(pg); wait_run(pg)
        pn = posted_names(pg)
        ok(sorted(pn) == sorted(NAMES) and len(F(pg, "posts")) == 1, "all 6 posted in one voucher, Arun Mehta too (%s)" % pn)
        ok([(x["vid"], x["name"]) for x in pg.evaluate("() => S.companies.c1.payrollLeftOut['202611'].include")] == [("pv11", "Arun Mehta")] and txt(pg, "[data-done-for]").startswith("Done for Nov 2026"), "the choice kept; done")

        print("== 4. Tally refuses two employees: the others posted in the same press, the two each with their own Post now")
        open_month(pg, {})
        pg.evaluate("() => { window.__f.refuse = ['Bina Rao', 'Chetan Kumar']; return true; }")
        press(pg); wait_run(pg)
        ps = F(pg, "posts")
        ok(len(ps) == 2 and sorted(emps_of(ps[0])) == sorted(NAMES) and sorted(emps_of(ps[1])) == sorted(["Arun Mehta", "Divya Shah", "Esha Gupta", "Farid Khan"]), "post all, Tally refuses: the other 4 posted in the same press (%s)" % [emps_of(x) for x in ps])
        ok(pg.locator("[data-wait-emp]").count() == 2 and pg.locator("[data-post-one='Bina Rao']").count() == 1 and pg.locator("[data-post-one='Chetan Kumar']").count() == 1, "the two listed, each with its own Post now")
        ws = txt(pg, "[data-wait-emp='Bina Rao'] [data-wait-said]")
        ok(ws == "Cost Centre 'Bina Rao' does not exist!", "Tally's exact words for Bina Rao (%s)" % ws)
        ok("Alter › Payroll Masters › Employee › Bina Rao" in txt(pg, "[data-wait-emp='Bina Rao'] [data-wait-fix]"), "the one-line fix (%s)" % txt(pg, "[data-wait-emp='Bina Rao'] [data-wait-fix]"))
        ok("101" in txt(pg, "[data-waiting]") and "4 employees posted to Tally" in txt(pg, "[data-waiting]"), "4 posted (voucher 101) said (%s)" % txt(pg, "[data-waiting]")[:120])
        shot(pg, "refused")
        pg.evaluate("() => { window.__f.refuse = []; window.__f.posts = []; return true; }")
        # (re-review S2) two presses at once: one posting
        pg.evaluate(GATE); pg.evaluate("() => { const b = document.querySelector(\"[data-post-one='Bina Rao']\"); b.click(); b.click(); return true; }"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 800)
        ps = F(pg, "posts")
        ok(len(ps) == 1 and emps_of(ps[0]) == ["Bina Rao"] and ps[0]["vouchers"][0]["id"].endswith("-p2"), "Post now: Bina Rao alone, in her own part (p2) (%s)" % [(x["vouchers"][0]["id"], emps_of(x)) for x in ps])
        ok(pg.locator("[data-wait-emp]").count() == 1 and pg.locator("[data-post-one='Chetan Kumar']").count() == 1 and F(pg, "entry")["state"] == "ready", "Chetan Kumar still waiting; the month not done yet")
        pg.evaluate(GATE); pg.click("[data-post-one='Chetan Kumar']"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 800)
        ps = F(pg, "posts")
        ok(len(ps) == 2 and emps_of(ps[1]) == ["Chetan Kumar"] and ps[1]["vouchers"][0]["id"].endswith("-p3"), "Post now: Chetan Kumar alone (p3)")
        allp = [n for x in ps for n in emps_of(x)]
        ok(len(allp) == len(set(allp)), "nobody posted twice")
        dn = txt(pg, "[data-done-for]")
        ok(dn.startswith("Done for Nov 2026") and all(n in dn for n in ("101", "102", "103")) and F(pg, "entry")["state"] == "approved", "Done for Nov 2026 with Tally's voucher numbers (%s)" % dn)

        print("== 5. two people in voucher 11, Include anyway for one: that one posted, the other still left out")
        open_month(pg, {"dup": True, "dup2": True})
        ok(pg.locator("[data-dup]").count() == 2 and pg.locator("[data-include='Arun Mehta']").count() == 1 and pg.locator("[data-include='Bina Rao']").count() == 1, "both found, each with Include anyway")
        pg.click("[data-include='Arun Mehta']"); settle(pg, 300)
        ok(pg.get_attribute("[data-dup='Arun Mehta']", "data-dup-state") == "included" and pg.get_attribute("[data-dup='Bina Rao']", "data-dup-state") == "out", "Include anyway: Arun Mehta only; Bina Rao still left out")
        press(pg); wait_run(pg)
        pn = posted_names(pg)
        ok("Arun Mehta" in pn and "Bina Rao" not in pn and len(pn) == 5, "posted: Arun Mehta with the others, Bina Rao not (%s)" % pn)
        inc = pg.evaluate("() => S.companies.c1.payrollLeftOut['202611']")
        ok([x["name"] for x in inc["include"]] == ["Arun Mehta"] and [x["name"] for x in inc["out"]] == ["Bina Rao"] and sorted(inc["out"][0]["emps"]) == ["Arun Mehta", "Bina Rao"], "kept per person, with everyone the voucher carries (%s)" % inc)

        print("== 6. a salary journal naming one employee: a question, the safe answer posts nothing")
        open_month(pg, {"journal": True})
        q = txt(pg, "[data-dup-journal='j7']")
        ok("Tally has a salary journal for Nov 2026 (journal 7, ₹5,00,000) naming Divya Shah. Is this month’s salary already in it?" in q and pg.locator("[data-dup]").count() == 0, "asked plainly; nobody left out by it (%s)" % q[:160])
        ok(pg.locator("[data-approve]").is_disabled() and "Answer the question in step 4 first" in txt(pg, "[data-approve-why]"), "Post waits for the answer (%s)" % txt(pg, "[data-approve-why]"))
        shot(pg, "journal")
        pg.click("[data-journal-in='j7']"); settle(pg, 300)
        ok(pg.locator("[data-approve]").is_disabled() and "already in Tally’s journal" in txt(pg, "[data-approve-why]") and "nothing is posted" in txt(pg, "[data-dup-journal='j7']"), "“Yes, it is in there”: nothing posted, said")
        pg.click("[data-journal-not='j7']"); settle(pg, 300)
        ok(not pg.locator("[data-approve]").is_disabled() and pg.evaluate("() => S.companies.c1.payrollLeftOut['202611'].include")[0].get("journal") is True, "“No, it is something else”: kept as the person's answer; Post open")
        press(pg); wait_run(pg)
        ok(sorted(posted_names(pg)) == sorted(NAMES), "posted: everyone (%s)" % posted_names(pg))

        print("== 7. Stop while Tally's latest is read: nothing posted")
        open_month(pg, {})
        pg.evaluate("() => { window.__f.readMs = 8000; return true; }")
        press(pg); pg.wait_for_function("() => { const x = document.querySelector('[data-run-step=read]'); return x && x.getAttribute('data-state') === 'now'; }", timeout=10000)
        ok(pg.locator("[data-run-stop]").count() == 1, "Stop offered while reading")
        pg.click("[data-run-stop]"); wait_run(pg, 30000)
        ok(not F(pg, "posts") and runst(pg).get("read") == "bad" and "Stopped" in txt(pg, "[data-run-step=read]") and not pg.locator("[data-approve]").is_disabled(), "stopped: nothing posted, said, Post again open (%s)" % runst(pg))

        print("== 7b. (readwait) two companies open on the Tally computer: the bridge stays busy, this company read: the press goes on")
        open_month(pg, {})
        pg.evaluate("() => { window.__f.busy = true; return true; }")
        press(pg); wait_run(pg, 40000)
        rw = txt(pg, "[data-run-step=read]")
        ok(F(pg, "line").get("reading") is True and runst(pg).get("read") == "done" and "longer than" not in rw and "still busy" not in rw and sorted(posted_names(pg)) == sorted(NAMES),
           "updating still on, this company's read newer: the read step done (no 3-minute wait, no timeout words), everyone posted (%s | %s)" % (runst(pg), rw[:120]))

        print("== 9. (S2) the page left while posting: nothing more sent (no split after a refusal, no salary after creating)")
        open_month(pg, {})
        pg.evaluate("() => { const F = window.__f; F.refuse = ['Bina Rao', 'Chetan Kumar']; F.leave = true; return true; }")
        press(pg); pg.wait_for_timeout(5000)
        ok(len(F(pg, "posts")) == 1, "refused, then the page left: the others not posted by a press nobody watches (%d postings)" % len(F(pg, "posts")))
        open_month(pg, {"notYet": ["Farid Khan"]})
        pg.evaluate("() => { const F = window.__f; F.leave = true; return true; }")
        press(pg); pg.wait_for_timeout(6000)
        ps = F(pg, "posts")
        ok(len(ps) == 1 and ps[0].get("masters") and not ps[0].get("vouchers"), "the employee created, then the page left: no salary posted (%s)" % [(len(x.get("masters") or []), len(x.get("vouchers") or [])) for x in ps])

        print("== 10. (paystale2) part 2 sent, Tally answered created 0 with no clean refusal, the sheet changed since: settled, remade, posted under a new id")
        STALE2 = """(o) => { const F = window.__f, id = (n) => 'dc-tp-202611-c1-p' + n, ago = new Date(Date.now() - 10 * 60000).toISOString();
          const d = (n, extra) => Object.assign({id: id(n), from: 'daily', kind: 'tallyPayroll', dedupe: 'payroll:202611', night_entry: 'e1', part: 1, parts: 1, title: 'Tally Payroll Nov 2026',
            vouchers: [{id: id(n), kind: 'tallyPayroll', date: '2026-11-30', employees: 5, gross: 1, net: 1, xml: '<VOUCHER/>'}], removed: false}, extra);
          F.items[id(1)] = d(1, {retiredBy: {at: ago, why: 'not in Tally'}, replacedBy: [id(2)], state: 'failed', sent: Object.assign({xml: '<VOUCHER/>', at: o.old ? '2026-12-05T10:00:00.000Z' : ago, answered: 'gone', dayGone: '2026-11-30'}, o.legacy ? {} : {asideFrom: 'none'}), results: {[id(1)]: {ok: false, state: 'failed', msg: 'Not in Tally (read from Tally)', at: ago}}});
          F.items[id(2)] = d(2, o.ok ? {state: 'posted', sent: {xml: '<VOUCHER/>', at: ago, via: 'bridge:go-abc123', answered: 'ok'}, results: {[id(2)]: {ok: true, state: 'posted', created: 1, tallyId: '120', at: ago}}}
            : {state: 'failed', sent: {xml: '<VOUCHER/>', at: ago, via: 'bridge:go-abc123'}, results: {[id(2)]: o.excepted ? {ok: false, state: 'failed', msg: "Tally refused it.", said: "Tally's reply: created 0 of 1, exceptions 1", outcomeUnknown: true, needsReview: true, at: ago}
              : {ok: false, state: 'failed', msg: 'Tally did not answer for this voucher.', said: 'Tally did not answer for this voucher.', outcomeUnknown: true, needsReview: true, at: ago}}});
          if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; }
          F.dayAt = new Date(Date.now() + 3600e3).toISOString(); F.tvouchers = o.found ? [{guid: 'g2', alter_id: 1, vno: '121', narration: 'Salary TDSDesk:' + id(2) + ' part 1 of 1', cancelled: false, optional: false, deleted_at: null, book_id: 'b1'}] : [];
          TCloud.st = TCloud.st || {}; TCloud.st.c1 = Object.assign({}, TCloud.st.c1, {books: [{book: 'b1', from: '2026-04-01'}]});
          const rs = S.books.salary.filter((r) => r.name !== 'Farid Khan'), sum = (k) => Math.round(rs.reduce((t, r) => t + (Number(r[k]) || 0), 0) * 100) / 100;
          F.entry = {id: 'e1', client_id: 'c1', source: 'payroll', dedupe: 'payroll:202611', work_ref: '', state: 'ready', updated_at: ago, why: '', reason: 'Payroll', evidence: [], checks: [],
            voucher: {type: 'Payroll', kind: 'tallyPayroll', date: '20261130', no: '', party: 'Salary Payable', period: '202611', book: '', lines: [], n: rs.length, gross: sum('gross'), net: sum('net'), ded: {}, narration: 'x'}};
          render(); return true; }"""
        open_month(pg, {}); pg.evaluate(STALE2, {}); settle(pg, 500)
        press(pg); wait_run(pg, 60000)
        ps = F(pg, "posts"); ids = [v["id"] for x in ps for v in x.get("vouchers", [])]
        ok(len(ps) == 1 and sorted(emps_of(ps[0])) == sorted(NAMES) and ids and not ids[0].endswith(("-p1", "-p2")), "settled, remade from the sheet (6), posted under a fresh id, never p1 or p2 again (%s %s)" % (ids, txt(pg, "[data-step=post]")[:300]))
        ok(F(pg, "entry")["voucher"]["n"] == 6 and F(pg, "entry")["state"] == "approved" and "already in Tally, on its way" not in txt(pg, "[data-step=post]"), "the entry made again with 6, approved; never the dead-end words")
        # part 2 answered with an exceptions count (set aside in Tally's Import Exceptions), settled as not in the books: never
        # remade and sent in another shape (accepting that copy would book the salary twice; 62e410ddf)
        open_month(pg, {}); pg.evaluate(STALE2, {"excepted": True}); settle(pg, 500)
        press(pg); wait_run(pg, 60000)
        ok(len(F(pg, "posts")) == 0 and "Import Exceptions" in txt(pg, "[data-step=post]"),
           "part 2 set aside in Tally's Import Exceptions: the month not remade, nothing sent, said (%s)" % txt(pg, "[data-step=post]")[:200])
        # 34126ae08: part 1 settled as not in Tally BEFORE FinCom kept what its settle rested on (no asideFrom), and the cloud
        # holding no answer from Tally for it: FinCom cannot tell whether Tally set it aside, so nothing is sent (never twice)
        open_month(pg, {}); pg.evaluate(STALE2, {"legacy": True}); settle(pg, 500)
        press(pg); wait_run(pg, 60000)
        ok(len(F(pg, "posts")) == 0 and "FinCom cannot tell what Tally said about it" in txt(pg, "[data-step=post]") and "never booked twice" in txt(pg, "[data-step=post]"),
           "part 1 settled before its settle was kept, no answer from Tally for it: nothing sent, said plainly (34126ae08) (%s)" % txt(pg, "[data-step=post]")[:200])
        # next-fix-payroll-aside-1229: part 1 SENT before 10-Dec-2026, settled only now with no words (asideFrom none), no answer
        # in the cloud: Tally may hold it in Import Exceptions, so nothing is sent; the page says why and offers the person's step
        open_month(pg, {}); pg.evaluate(STALE2, {"old": True}); settle(pg, 500)
        press(pg); wait_run(pg, 60000); settle(pg, 1500)
        ok(len(F(pg, "posts")) == 0 and "FinCom cannot tell what Tally said about it" in txt(pg, "[data-step=post]") and "Import Exceptions" in txt(pg, "[data-step=post]") and pg.locator("[data-again-ask]").count() == 1,
           "part 1 sent 05-Dec, settled now with no words: nothing sent, said plainly, 'Deleted in Tally – post again' offered (%s)" % txt(pg, "[data-step=post]")[:300])
        for what, o in (("found in Tally's day book", {"found": True}), ("answered created 1", {"ok": True})):
            open_month(pg, {}); pg.evaluate(STALE2, o); settle(pg, 500)
            press(pg); wait_run(pg, 60000)
            print("   (%s) %s" % (what, txt(pg, "[data-run-step=post]")[:220].replace("\n", " "))); ok(not F(pg, "posts") and F(pg, "entry")["voucher"]["n"] == 5, "part 2 %s: still blocks making the month again, nothing posted (%s)" % (what, txt(pg, "[data-run-step=post]")[:200]))

        print("== 8. (next-auto-finish) Tally refuses two with no clean refusal flag, its counts saying it made nothing: no wait, the others posted at once")
        open_month(pg, {})
        pg.evaluate("() => { const F = window.__f; F.refuse = ['Bina Rao', 'Chetan Kumar']; F.unclean = true; F.dayAt = ''; window.FinComPayroll.retire.ms = 330000;"
                    " TCloud.st = TCloud.st || {}; TCloud.st.c1 = Object.assign({}, TCloud.st.c1, {books: [{book: 'b1', from: '2026-04-01'}]}); return true; }")
        press(pg)
        seen_wait = pg.evaluate("() => new Promise((r) => { let hit = false; const t0 = Date.now(); const go = () => { const w = (document.querySelector('[data-run-step=post]') || {}).textContent || ''; if (/still holds FinCom’s id|Update now/.test(w)) hit = true; const run = document.querySelector('[data-run]'); if ((run && run.getAttribute('data-run') !== 'going' && Date.now() - t0 > 1500) || Date.now() - t0 > 40000) return r(hit); setTimeout(go, 100); }; go(); })")
        wait_run(pg, 60000)
        ps = F(pg, "posts")
        last = emps_of(ps[-1]) if ps else []
        ok(not seen_wait and len(ps) >= 2 and sorted(last) == sorted(["Arun Mehta", "Divya Shah", "Esha Gupta", "Farid Khan"]) and not ps[-1]["vouchers"][0]["id"].endswith("-p1"),
           "Tally said it made nothing: no 5-minute wait, no Update now; the other 4 posted at once under a new id, never p1 (%s)" % [(x["vouchers"][0]["id"][-3:], emps_of(x)) for x in ps])
        ok(pg.locator("[data-wait-emp]").count() == 2, "the two refused listed (%d)" % pg.locator("[data-wait-emp]").count())
        if pg.locator("[data-wait-emp]").count() != 2: print("   (debug) %s\n%s" % (txt(pg, "[data-step=post]")[:1500], json.dumps([(k, v.get("heldBack") and 1, v.get("state"), v.get("retiredBy") and 1, v.get("removed")) for k, v in F(pg, "items").items()])))
        pg.evaluate("() => { window.FinComPayroll.retire.ms = 330000; window.__f.unclean = false; return true; }")
        ok(not errors, "no page error %s" % errors[:2])
        br.close()
finally:
    srv.shutdown()
print("\nrun_payroll_one_press: " + ("all passed" if not fails else "FAIL (%d failed)" % len(fails)))
sys.exit(1 if fails else 0)
