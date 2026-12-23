// node run_itc_final.js - the decision on each line of 2B reconciliation into GSTR-3B table 4 (next-itc-simple; the owner,
// 24-Oct-2026: "what to do with the credit.. available in ITC (books) but not in 2B, we should be able to take it; and in
// 2B but we want to take it in following months.. one main tab should be Final credit taking into 3B.. option to increase
// or decrease like TDS add deduction or remove"). app/src/lib/itcSync.js (ITCDec) and app/src/lib/itcFinal.js (ITCF, the
// wrap of GSTR.threeBm) loaded beside the app's own GSTR, GST2B. Made-up books, worked out by hand:
//   April: Alpha A/101 (tax 1,800, in May's 2B), Beta B/7 (3,600, in April's 2B), Delta D/9 (5,400 in the books, 4,500 in
//          2B), Echo E/1 (900, never in 2B); April's 2B also Omega O/5 (900, not in the books) and Sigma's credit note CN/1
//          (180, not in the books)
//   May:   Foxtrot F/2 (1,440, in May's 2B)
//  0. nothing decided: 3B exactly as before (the wrap against GSTR.threeBm alone), April 4(A)(5) 3,600 + 4,500 - 180 = 7,920
//  1. each decision moves 4(A)(5) of its month by hand-worked amounts, and the carried credit with it
//  2. a line not taken is carried forward to the next month until taken or dropped
//  3. the old remarks and follow-up decisions are read as decisions, the latest wins
//  4. adjustments add to / take from their 3B line; removed, they stop counting and stay in the trail
//  5. the Excel brought back (ITCF.preview / applyImport): decisions, months, notes and adjustments as in the file
const fs = require("fs"), path = require("path"), vm = require("vm");
const {load, HTML} = require("./harness");
const NAMES = ["num", "r2", "xesc", "esc", "MONTHS", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "Books", "LedMaster", "GSTR", "GSTAdv", "GSTRev", "GSTAmend", "GST2B", "INR",
  "normName", "nameSim", "ITCT", "GSTSet", "CustIMS", "GSTF", "GSTQ", "ITCLock", "inregRows"];
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const {ctx, x} = load(HTML, NAMES);
const CMP = "09AAACZ1234A1Z5", reg = "09", G = x.GSTR, H = ["igst", "cgst", "sgst", "cess"];
ctx.S.companies = {t: {id: "t", name: "Zeta Traders", gstin: CMP, choices: {}}}; ctx.S.coId = "t"; ctx.CO = () => ctx.S.companies.t;
ctx.saveBooks = () => {}; ctx.render = () => {}; ctx.Cloud = {st: {email: "test@zz.test"}};
// the two app modules, as the browser runs them (their imports and exports taken off)
const APP = path.join(__dirname, "..", "app", "src", "lib");
const strip = (f) => fs.readFileSync(path.join(APP, f), "utf8").replace(/^import .*$/mg, "").replace(/^export (const|function|async function) /mg, "$1 ");
vm.runInContext("globalThis.__sync = (function(){" + strip("itcSync.js") + "\n; return {DECS, DEC_LABEL}; })();\n(function(){ const {DECS, DEC_LABEL} = globalThis.__sync;\n" + strip("itcFinal.js") + "\n})();", ctx);
const ITCF = ctx.ITCF, ITCDec = ctx.ITCDec, Adj = ctx.ITCAdj;
ok(typeof ITCF === "object" && G.threeBm.itcFinal === true, "GSTR.threeBm is wrapped by ITCF");
const V = (id, date, no, party, gstin, taxable, cgst) => ({id, type: "Purchase", date, no, party, gstin, pos: "", cmp: CMP, narr: "", hsn: [], cancel: false, opt: false,
  ent: [{l: "Office Expenses", a: -taxable}, {l: "Input CGST", a: -cgst}, {l: "Input SGST", a: -cgst}, {l: party, a: taxable + 2 * cgst}]});
const GA = "09AABCA1111A1Z1", GB = "09AABCB2222B1Z2", GD = "09AABCD5555E1Z6", GE = "09AABCE6666F1Z7", GO = "09AABCO4444D1Z4", GS = "09AABCS7777G1Z8", GF = "09AABCF8888H1Z9";
const vs = [V("a1", "20260405", "A/101", "Alpha Supplies", GA, 10000, 900), V("b1", "20260410", "B/7", "Beta Traders", GB, 20000, 1800),
  V("d1", "20260412", "D/9", "Delta Services", GD, 30000, 2700), V("e1", "20260418", "E/1", "Echo Stores", GE, 5000, 450), V("f1", "20260508", "F/2", "Foxtrot Labs", GF, 8000, 720),
  {id: "s1", type: "Sales", date: "20260420", no: "S/1", party: "Kilo Retail", gstin: "", pos: "", cmp: CMP, narr: "", hsn: [], ent: [{l: "Kilo Retail", a: -236000}, {l: "Sales", a: 200000}, {l: "CGST", a: 18000}, {l: "SGST", a: 18000}]},
  {id: "s2", type: "Sales", date: "20260520", no: "S/2", party: "Kilo Retail", gstin: "", pos: "", cmp: CMP, narr: "", hsn: [], ent: [{l: "Kilo Retail", a: -118000}, {l: "Sales", a: 100000}, {l: "CGST", a: 9000}, {l: "SGST", a: 9000}]}];
const row = (ym, gstin, party, no, date, taxable, cgst, dir = 1) => ({no, noN: no.replace(/[^A-Z0-9]/gi, "").toUpperCase(), ym, dir, ims: "N", key: ym.slice(4) + ym.slice(0, 4) + "|" + (dir < 0 ? "cdnr" : "b2b") + "|" + gstin + "|" + no + "|" + date,
  pos: reg, rcm: false, sec: dir < 0 ? "cdnr" : "b2b", typ: "R", val: taxable + 2 * cgst, cess: 0, cgst, sgst: cgst, igst: 0, date, gstin, party, itcavl: "Y", taxable});
const TWOB = {[CMP + "|042026"]: {ym: "202604", gstin: CMP, period: "042026", rows: [row("202604", GB, "BETA TRADERS", "B/7", "20260410", 20000, 1800), row("202604", GD, "DELTA SERVICES", "D/9", "20260412", 25000, 2250),
    row("202604", GO, "OMEGA LOGISTICS", "O/5", "20260415", 5000, 450), row("202604", GS, "SIGMA PAPER", "CN/1", "20260416", 1000, 90, -1)]},
  [CMP + "|052026"]: {ym: "202605", gstin: CMP, period: "052026", rows: [row("202605", GA, "ALPHA SUPPLIES", "A/101", "20260405", 10000, 900), row("202605", GF, "FOXTROT LABS", "F/2", "20260508", 8000, 720)]}};
function books() {
  const b = {cid: "t", vouchers: vs, meta: {from: "20260401", to: "20260531", gstins: [CMP], bills: 1}, under: {}, groups: {}, gstins: {}, states: {}, challans: [], alloc: {}, certs: [], twoBs: JSON.parse(JSON.stringify(TWOB)),
    gstOpen: {[reg]: {igst: 0, cgst: 0, sgst: 0, cess: 0}}};
  ["Alpha Supplies", "Beta Traders", "Delta Services", "Echo Stores", "Foxtrot Labs"].forEach((p) => { b.under[p] = "Sundry Creditors"; });
  b.under["Kilo Retail"] = "Sundry Debtors"; b.under.Sales = "Sales Accounts"; b.groups = {"Sundry Creditors": "Current Liabilities", "Sundry Debtors": "Current Assets", "Sales Accounts": "Primary"};
  b.map = x.Books.mapLedgers(vs, {});
  const set = (n, o) => { b.map[n] = Object.assign(b.map[n] || {n: 0}, o, {ok: true, byHand: true}); };
  ["CGST", "SGST"].forEach((t) => { set(t, {what: "gst", kind: "gst", tax: t, side: "output", reg}); set("Input " + t, {what: "gst", kind: "gst", tax: t, side: "input", reg}); });
  ctx.S.books = b; G._carry = null; x.GST2B._memo = null; return b;
}
const near = (a, c) => Math.abs(a - c) < 0.01, tax = (o) => Math.round(H.reduce((a, k) => a + ((o || {})[k] || 0), 0) * 100) / 100;
const f = (o) => H.map((h) => Math.round(((o || {})[h] || 0) * 100) / 100).join("/");
const T = (ym) => { G._carry = null; return G.threeBm(ym, reg); };
const a5 = (ym) => tax(T(ym).other);
const line = (no) => ITCF.rows(reg).find((r) => r.no === no || r.bookNo === no);
const inMonth = (ym, no) => ITCF.month(reg, ym).rows.find((r) => r.no === no || r.bookNo === no);
const decide = (no, d, ym, M) => { const r = line(no); ok(!!r, "the line " + no + " is there"); if (r) ITCF.decide(reg, [r], d, ym, M); };

// ---- 0. nothing decided: 3B as before
books();
const same = (ym) => { const w = T(ym), o = G.threeBm.orig.call(G, ym, reg); return ["other", "itc", "netItc", "rev1", "rev2"].every((k) => H.every((h) => near(w[k][h], o[k][h]))) && H.every((h) => near(w.pay.carry[h], o.pay.carry[h])) && near(tax(w.held), tax(o.held)) && near(tax(w.released), tax(o.released)) && near(tax(w.cn2b), tax(o.cn2b)); };
ok(same("202604") && same("202605"), "0. nothing decided: April and May 3B are exactly GSTR.threeBm's (4(A)(5), 4(C), held, released, credit notes, the credit carried)");
ok(near(a5("202604"), 7920), "April 4(A)(5) 7,920: Beta 3,600 + Delta 4,500 (the lower) - Sigma's credit note 180; Alpha (in May's 2B) and Echo (not in 2B) wait (" + a5("202604") + ")");
ok(near(a5("202605"), 1440 + 1800), "May 4(A)(5) 3,240: Foxtrot 1,440 + Alpha 1,800 taken when May's 2B shows it (" + a5("202605") + ")");
const chips = (ym) => { const m = {}; ITCF.month(reg, ym).rows.forEach((r) => { m[r.chip] = (m[r.chip] || 0) + 1; }); return m; };
const c4 = chips("202604");
ok(c4.matched === 1 && c4.diff === 1 && c4.books === 2 && c4["2b"] === 2, "April's chips: matched 1 (Beta), amount differs 1 (Delta), in books not in 2B 2 (Alpha, Echo), in 2B not in books 2 (Omega, Sigma) (" + JSON.stringify(c4) + ")");
ok(inMonth("202604", "A/101").show.code === "later" && inMonth("202604", "A/101").show.ym === "202605", "Alpha in April: FinCom's rule shows Take in a later month, May-2026");
ok(inMonth("202604", "E/1").show.code === "follow" && inMonth("202604", "O/5").show.code === "book" && inMonth("202604", "B/7").show.code === "now", "Echo: Follow up (held for 2B); Omega: Book in Tally; Beta: Take now");
const c5 = chips("202605");
ok(c5.cf >= 2 && inMonth("202605", "E/1") && inMonth("202605", "E/1").chip === "cf" && inMonth("202605", "A/101").chip === "cf", "2. May: Echo (not taken in April) and Alpha (booked in April, in May's 2B) are Carried forward (" + JSON.stringify(c5) + ")");

// ---- 1. each decision moves its month's 4(A)(5)
const base4 = a5("202604"), base5 = a5("202605"), net4 = tax(T("202604").netItc), cash4 = tax(T("202604").pay.cash);
decide("E/1", "booksnow", "", "202604");
ok(near(a5("202604") - base4, 900), "Take now though not in 2B on Echo in April: April 4(A)(5) + 900 (" + (a5("202604") - base4) + ")");
ok(inMonth("202604", "E/1").show.code === "booksnow" && !inMonth("202605", "E/1"), "Echo taken in April: no longer carried to May");
decide("E/1", "follow", "", "202604");
ok(near(a5("202604"), base4) && inMonth("202605", "E/1") && inMonth("202605", "E/1").chip === "cf", "back to Follow up: April as before, Echo carried forward to May again");
decide("E/1", "now", "", "202605");
ok(near(a5("202605") - base5, 900) && near(a5("202604"), base4), "2. Echo taken now from May's carried forward: May + 900, April unchanged (" + (a5("202605") - base5) + ")");
ok(inMonth("202605", "E/1").show.code === "now" && inMonth("202604", "E/1").show.code === "later" && inMonth("202604", "E/1").show.ym === "202605", "in April Echo reads Take in a later month, May-2026; in May Take now");
decide("B/7", "later", "202606", "202604");
ok(near(a5("202604") - base4, -3600) && near(a5("202606"), 3600), "Take in a later month (Jun-2026) on Beta: April - 3,600, June + 3,600 (" + (a5("202604") - base4) + ", " + a5("202606") + ")");
ok(inMonth("202606", "B/7") && inMonth("202606", "B/7").chip === "cf", "Beta shows in June as Carried forward");
ok(near(tax(T("202604").pay.cash) - cash4, 3600) && near(tax(T("202604").netItc) - net4, -3600), "April's 4(C) - 3,600, and the tax to pay in cash + 3,600 (the payment worked out again)");
decide("B/7", "now", "", "202604");
decide("O/5", "now", "", "202604");
ok(near(a5("202604") - base4, 900), "Take now on Omega (only in 2B): April + 900 (" + (a5("202604") - base4) + ")");
decide("O/5", "book", "", "202604");
// review of 2ba5ac184: a credit note always reduces the credit in the month it is taken: Reverse refused, with the reason
{ const x = ITCF.decide(reg, [line("CN/1")], "reverse", "", "202604");
  ok(x.refused.length === 1 && /credit note always reduces/.test(x.why || "") && near(a5("202604") - base4, 0), "Reverse on Sigma's credit note in 2B: refused (" + x.why + "), April as before"); }
ok(ITCF.setElig(reg, line("CN/1"), "ineligible") === false && near(a5("202604") - base4, 0) && near(tax(T("202604").rev1), 0), "Ineligible on the credit note: refused, nothing in 4(B)(1)");
decide("CN/1", "later", "202605", "202604");
ok(near(a5("202604") - base4, 180) && near(a5("202605") - base5, 900 - 180), "the credit note taken in May instead: April + 180, May - 180 (+ 900 Echo) (it reduces the month it is taken)");
decide("CN/1", "", "", "202604");
decide("D/9", "booksnow", "", "202604");
ok(near(a5("202604") - base4, 900), "Delta, Take the books' amount though 2B is lower: + 900, the excess (" + (a5("202604") - base4) + ")");
decide("D/9", "correct", "", "202604");
ok(near(a5("202604"), base4) && ITCF.letters(reg, ITCF.month(reg, "202604").rows).some((s) => s.gstin === GD), "Ask supplier to correct on Delta: the lower is taken as before, Delta is among the suppliers to write to");
decide("A/101", "reverse", "", "202604");
ok(near(a5("202605") - base5, 900 - 1800), "Reverse / do not take on Alpha: not taken in May (May - 1,800; + 900 Echo) (" + (a5("202605") - base5) + ")");
ok(!inMonth("202606", "A/101"), "a reversed line is not carried forward");
decide("A/101", "", "", "202604");
ok(near(a5("202605") - base5, 900), "taken off: Alpha back to FinCom's rule, taken in May");
const t4 = ITCF.table4(reg, "202604"), tw = T("202604");
ok(H.every((h) => near(Object.fromEntries(t4.lines)["4A5"][h], tw.other[h]) && near(Object.fromEntries(t4.lines)["4C"][h], tw.netItc[h])), "Final credit for 3B's table 4 is GSTR-3B's (4(A)(5), 4(C))");

// ---- 3. the old remarks and follow-up decisions
const b = ctx.S.books;
b.reco2b = {confirm: {}, link: {}, tag: {e1: {tag: "Reverse in 3B", at: new Date(Date.now() + 60000).toISOString()}}};
ok(line("E/1").e.code === "reverse" && line("E/1").s.src === "remark", "a remark made later than the decision (Reverse in 3B on Echo) is the decision now (" + line("E/1").e.code + ")");
b.reco2b.tag = {["042026|b2b|" + GO + "|O/5|20260415"]: {tag: "Booked in a later month", at: "2026-01-01T00:00:00Z"}};
ok(line("O/5").e.code === "book", "an older remark does not override a decision made since (Omega stays Book in Tally)");
delete b.itcDec[reg + "|" + line("O/5").key];
ok(line("O/5").e.code === "later" && !line("O/5").e.C && inMonth("202605", "O/5") && inMonth("202605", "O/5").chip === "cf", "Booked in a later month (old remark): Take in a later month with the month to pick; carried forward to May");
b.itcTrack = {[reg]: {dec: {["P|" + GO + "|O5|1"]: {act: "reject", at: "20990101"}}, sent: {}, contact: {}}};
ok(line("O/5").e.code === "reverse" && line("O/5").s.src === "follow-up", "an ITC follow-up decision (reject in IMS) reads as Reverse / do not take");
b.reco2b.tag = {}; b.itcTrack = {}; b.itcDec = {};
ok(near(a5("202604"), base4) && near(a5("202605"), base5), "every decision taken off: back to as before");

// ---- 4. adjustments
const r0 = T("202604");
const add1 = Adj.save(reg, "202604", {line: "4A5", head: "igst", amt: "500", reason: "credit note after the books closed"});
const add2 = Adj.save(reg, "202604", {line: "4B1", head: "cgst", amt: "-100", reason: "reversal written back"});
ok(add1.ok && add2.ok && !Adj.save(reg, "202604", {line: "4A5", head: "igst", amt: "", reason: "x"}).ok && !Adj.save(reg, "202604", {line: "4A5", head: "igst", amt: "10", reason: ""}).ok, "an adjustment needs an amount and a reason");
const r1 = T("202604");
ok(near(r1.other.igst - r0.other.igst, 500) && near(r1.rev1.cgst - r0.rev1.cgst, -100) && near(tax(r1.netItc) - tax(r0.netItc), 600), "+ 500 IGST on 4(A)(5) and - 100 CGST on 4(B)(1): 4(C) + 600 (" + f(r1.other) + ")");
ok(near(r1.pay.carry.igst + r1.pay.use.igst.igst + r1.pay.use.igst.cgst + r1.pay.use.igst.sgst, r1.netItc.igst + r1.opening.igst), "the payment is worked out again with the new credit");
ok(Adj.remove(add1.id, "").ok === false && Adj.remove(add1.id, "typed twice").ok, "removing asks the reason");
const r2 = T("202604");
ok(near(r2.other.igst, r0.other.igst) && Adj.removed(reg, "202604").length === 1 && Adj.list(reg, "202604").length === 1, "removed: 4(A)(5) as before; kept in the trail");

// ---- 5. the Excel brought back
const d = ITCF.excelData(reg, "202604");
ok(d.rows.length === ITCF.month(reg, "202604").rows.length && d.rows.every((y) => y.key) && d.base["4A5"] && d.adj.length === 1, "the Excel's data: a row a line with its key, the base figures, this month's adjustments");
const edit = d.rows.map((y) => ({row: 0, key: y.key, dec: y.dec, takeIn: y.takeIn, note: y.note, party: y.party, no: y.no || y.bookNo}));
edit.find((y) => y.no === "E/1").dec = "Take now though not in 2B";
edit.find((y) => y.no === "B/7").dec = "Take in a later month"; edit.find((y) => y.no === "B/7").takeIn = x.GSTR.label("202606");
edit.find((y) => y.no === "O/5").note = "asked the supplier";
edit.push({row: 99, key: "B|zz|ZZ|1", dec: "Take now", party: "Nobody", no: "ZZ"});
const p = ITCF.preview(reg, "202604", {rows: edit.filter((y) => y.no !== "F/2"), adj: [{id: d.adj[0].id, head: "CGST", amt: -150, reason: "reversal written back", line: "4(B)(1) Reversed: rules 38, 42, 43 and section 17(5)"},
  {head: "SGST", amt: 250, reason: "missed invoice", line: "4(A)(5) All other ITC"}]});
ok(p.changes.length === 2 && p.notes.length === 1 && p.unknown.length === 1 && p.adj.add.length === 1 && p.adj.edit.length === 1 && p.adj.del.length === 0, "preview: 2 decisions, 1 note, 1 unknown key refused, 1 adjustment added and 1 changed (" + [p.changes.length, p.notes.length, p.unknown.length, p.adj.add.length, p.adj.edit.length].join(",") + ")");
const bad = ITCF.preview(reg, "202604", {rows: [{key: d.rows.find((y) => (y.no || y.bookNo) === "O/5").key, dec: "Take now though not in 2B"}, {key: d.rows.find((y) => (y.no || y.bookNo) === "B/7").key, dec: "Pay the supplier"}], adj: []});
ok(bad.refused.length === 2 && bad.missing.length === d.rows.length - 2, "a choice a line cannot take, and a word that is no choice, are refused; lines not in the file are left as they are");
ITCF.applyImport(reg, "202604", p);
ok(line("E/1").e.code === "booksnow" && line("B/7").e.code === "later" && line("B/7").e.C === "202606" && (line("O/5").s || {}).note === "asked the supplier", "Apply: the decisions, the month and the note as in the file");
const fin = T("202604");
ok(near(fin.other.igst - r0.other.igst, 0) && near(tax(fin.other) - tax(r0.other), 900 - 3600 + 250) && near(fin.rev1.cgst - r0.rev1.cgst, -150), "and 3B: Echo + 900, Beta - 3,600, the new adjustment + 250, 4(B)(1) - 150 (" + f(fin.other) + ")");

// ---- 6. a travel agent's journal (Leads, 24-Oct-2026: JMD): the ticket and the fee in one expense line, GST only on the
// fee, no rate anywhere in the books. The rate is never assumed (the owner: "if charged 5% then no ITC, if charged 18% then
// full ITC"): Tally's rate on the line, a tax ledger's name, the narration, else 2B's own rate; none: rate unknown
{
  const J = (id, date, no, value, cg, extra) => Object.assign({id, type: "Journal", date, no, party: "Juno Travels", gstin: GJ, pos: "", cmp: CMP, narr: "", hsn: [],
    ent: [{l: "Tour & Travels", a: -value}, {l: "Input CGST", a: -cg}, {l: "Input SGST", a: -cg}, {l: "Juno Travels", a: value + 2 * cg}]}, extra || {});
  const GJ = "09AAJFJ4444D1Z4";
  const b0 = books();
  b0.vouchers = vs.concat([J("j1", "20260602", "JE/1", 36630, 90), J("j2", "20260603", "JE/2", 40000, 90), J("j3", "20260604", "JE/3", 40000, 90), J("j4", "20260605", "JE/4", 21000, 50, {narr: "service charge @ 5%"}),
    J("j5", "20260606", "JE/5", 40000, 90)]);
  b0.under["Juno Travels"] = "Sundry Creditors"; b0.map = x.Books.mapLedgers(b0.vouchers, {});
  ["CGST", "SGST"].forEach((t) => { b0.map[t] = Object.assign(b0.map[t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "output", reg, ok: true, byHand: true}); b0.map["Input " + t] = Object.assign(b0.map["Input " + t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "input", reg, ok: true, byHand: true}); });
  b0.twoBs[CMP + "|062026"] = {ym: "202606", gstin: CMP, period: "062026", rows: [row("202606", GJ, "JUNO TRAVELS", "JE/1", "20260602", 1000, 90), row("202606", GJ, "JUNO TRAVELS", "JE/2", "20260603", 3600, 90),
    row("202606", GJ, "JUNO TRAVELS", "JE/3", "20260604", 7000, 90)]};
  x.GST2B._memo = null; G._carry = null;
  const docs = Object.fromEntries(x.GST2B.bookDocs().filter((d) => d.party === "Juno Travels").map((d) => [d.no, d]));
  ok(docs["JE/1"].ru && docs["JE/1"].taxable === 36630 && !docs["JE/1"].gstRate, "6. JE/1: no rate in the books: rate unknown, nothing assumed");
  ok(docs["JE/4"].gstRate === 5 && docs["JE/4"].taxable === 2000 && docs["JE/4"].other === 19000 && docs["JE/4"].noItc, "JE/4: 5% in its narration: its value 2,000 (the tax at 5%), the rest apart, no ITC");
  const r1 = line("JE/1"), r2 = line("JE/2"), r3 = line("JE/3"), r4 = line("JE/4"), r5 = line("JE/5");
  ok(r1.kind === "pair" && r1.status === "matched" && !r1.noItc && !r1.rateUnknown && r1.e.C === "202606", "JE/1 in 2B at 18% (180 on 1,000): matched, full ITC taken in June");
  ok(r2.kind === "pair" && r2.noItc && !r2.e.C && inMonth("202606", "JE/2").show.code === "reverse", "JE/2 in 2B at 5% (180 on 3,600): matched, \"5% tour operator rate: no ITC\", not taken (Reverse / do not take)");
  ok(r3.kind === "pair" && r3.status === "diff" && r3.rateUnknown, "JE/3 with no GST rate in 2B either (180 on 7,000): Amount differs, rate unknown");
  ok(r4.noItc && !r4.e.C && r5.rateUnknown, "JE/4 (5% in the books, not in 2B): no ITC; JE/5 (not in 2B, no rate): rate unknown");
  const jun = T("202606");
  ok(near(tax(jun.other), 180) && near(tax(jun.held), 180 + 180 + 100 + 180), "June 4(A)(5): JE/1 180 taken; JE/2 and JE/4 (5%), JE/3 (rate unknown) and JE/5 (not in 2B) not until decided (" + tax(jun.other) + ", held " + tax(jun.held) + ")");
  ok(inMonth("202606", "JE/3").show.code === "follow", "JE/3, rate unknown: Follow up (FinCom's rule), to be decided");
  decide("JE/3", "now", "", "202606");
  ok(near(tax(T("202606").other), 360), "JE/3 decided Take now: June + 180");
}

// ---- 6b. 5% is not a no-ITC rate by itself: since 22-Sep-2025 (Notification 9/2025-CT(Rate)) most 5% goods carry ITC.
// No credit only with evidence of a no-ITC service (tour operator, hotel room, beauty/wellness, passenger transport)
{
  const GQ = "09AABCQ3333Q1Z3";
  const P = (id, no, led, narr, value, cg, hsn) => ({id, type: "Journal", date: "20260610", no, party: "Quill Supplies", gstin: GQ, pos: "", cmp: CMP, narr, hsn: hsn || [],
    ent: [{l: led, a: -value}, {l: "Input CGST", a: -cg}, {l: "Input SGST", a: -cg}, {l: "Quill Supplies", a: value + 2 * cg}]});
  const b6 = books();
  b6.vouchers = vs.concat([P("q1", "Q/1", "Purchases", "steel rods @ 5%", 21000, 50), P("q2", "Q/2", "Purchases", "tour operator package @ 5%", 21000, 50),
    P("q3", "Q/3", "Purchases", "@ 5%", 21000, 50, ["998552"]), P("q4", "Q/4", "Purchases", "", 40000, 90)]);
  b6.under["Quill Supplies"] = "Sundry Creditors"; b6.map = x.Books.mapLedgers(b6.vouchers, {});
  ["CGST", "SGST"].forEach((t) => { b6.map[t] = Object.assign(b6.map[t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "output", reg, ok: true, byHand: true}); b6.map["Input " + t] = Object.assign(b6.map["Input " + t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "input", reg, ok: true, byHand: true}); });
  b6.twoBs[CMP + "|062026"] = {ym: "202606", gstin: CMP, period: "062026", rows: [row("202606", GQ, "QUILL SUPPLIES", "Q/4", "20260610", 3600, 90)]};
  x.GST2B._memo = null; G._carry = null;
  const d = Object.fromEntries(x.GST2B.bookDocs().filter((v) => v.party === "Quill Supplies").map((v) => [v.no, v]));
  ok(d["Q/1"].gstRate === 5 && d["Q/1"].taxable === 2000 && !d["Q/1"].noItc && !line("Q/1").noItc, "6b. Q/1 5% goods (steel rods): ITC kept");
  ok(d["Q/2"].gstRate === 5 && d["Q/2"].noItc && line("Q/2").noItc, "Q/2 5% tour operator: no ITC (" + d["Q/2"].noItc + ")");
  ok(d["Q/3"].gstRate === 5 && d["Q/3"].noItc, "Q/3 5% with SAC 998552 (tour operator): no ITC");
  const q4 = line("Q/4");
  ok(q4.kind === "pair" && !q4.noItc && q4.e.C === "202606", "Q/4 rate only from 2B (5%), no service named: ITC taken");
  // the review: restaurant bills with no SAC; 7.5% (residential real estate, no ITC) held; words that only look like a service
  const GR = "09AABCR4444R1Z4", R = (id, no, party, gstin, led, narr, value, cg) => ({id, type: "Journal", date: "20260611", no, party, gstin, pos: "", cmp: CMP, narr, hsn: [],
    ent: [{l: led, a: -value}, {l: "Input CGST", a: -cg}, {l: "Input SGST", a: -cg}, {l: party, a: value + 2 * cg}]});
  b6.vouchers = b6.vouchers.concat([R("r1", "R/1", "Quill Supplies", GQ, "Staff Welfare \u2013 restaurant", "@ 5%", 21000, 50),
    R("r2", "R/2", "Quill Supplies", GQ, "Purchase \u2013 Beauty Products", "@ 5%", 21000, 50), R("r3", "R/3", "Quill Supplies", GQ, "Purchase - Cold room", "@ 5%", 21000, 50),
    R("r4", "R/4", "Royal Tours", GR, "Purchases", "@ 5%", 21000, 50), R("r5", "R/5", "Quill Supplies", GQ, "Purchases", "", 40000, 150)]);
  b6.under["Royal Tours"] = "Sundry Creditors"; b6.map = Object.assign(x.Books.mapLedgers(b6.vouchers, {}), Object.fromEntries(["CGST", "SGST", "Input CGST", "Input SGST"].map((k) => [k, b6.map[k]])));
  b6.twoBs[CMP + "|062026"].rows.push(row("202606", GQ, "QUILL SUPPLIES", "R/5", "20260611", 4000, 150));
  x.GST2B._memo = null; G._carry = null;
  const e = Object.fromEntries(x.GST2B.bookDocs().filter((v) => v.no.startsWith("R/")).map((v) => [v.no, v]));
  ok(e["R/1"].gstRate === 5 && e["R/1"].noItc && line("R/1").noItc, "R/1 5% \u201cStaff Welfare \u2013 restaurant\u201d: no ITC (" + e["R/1"].noItc + ")");
  ok(!e["R/2"].noItc && !e["R/3"].noItc && !e["R/4"].noItc && e["R/4"].gstRate === 5, "R/2 Beauty Products, R/3 Cold room goods, R/4 party Royal Tours selling goods, all at 5%: ITC kept");
  const r5 = line("R/5");
  ok(r5.kind === "pair" && /7\.5% real estate rate: no ITC/.test(r5.noItc || "") && !r5.e.C, "R/5 in 2B at 7.5% (300 on 4,000), no rate in the books: no ITC, held for a decision (" + r5.noItc + ")");
  ok(x.GST2B.rateOf({taxable: 1000, igst: 75}) === 7.5 && x.GST2B.rateOf({taxable: 1000, cgst: 37.5, sgst: 37.5}) === 7.5, "rateOf knows 7.5% (residential real estate)");
}

// ---- 7. eligibility (next-itc-excel-edit; the owner: "if I want to change .. not-to-be-taken to eligible or vice versa"):
// each line's Eligible? (as the books have it unless a person says otherwise) moves 4(B)(1) as the books' own 17(5) does
{
  const GK = "09AABCK9999J1Z2", b7 = books();
  b7.vouchers = vs.concat([Object.assign(V("k1", "20260420", "K/1", "Kappa Caterers", GK, 2000, 180), {ineligibleFlag: true})]);
  b7.under["Kappa Caterers"] = "Sundry Creditors"; b7.map = x.Books.mapLedgers(b7.vouchers, {});
  ["CGST", "SGST"].forEach((t) => { b7.map[t] = Object.assign(b7.map[t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "output", reg, ok: true, byHand: true}); b7.map["Input " + t] = Object.assign(b7.map["Input " + t] || {n: 0}, {what: "gst", kind: "gst", tax: t, side: "input", reg, ok: true, byHand: true}); });
  b7.twoBs[CMP + "|042026"].rows.push(row("202604", GK, "KAPPA CATERERS", "K/1", "20260420", 2000, 180));
  x.GST2B._memo = null; G._carry = null;
  const o = G.threeBm.orig.call(G, "202604", reg), t0 = T("202604");
  ok(H.every((h) => near(t0.rev1[h], o.rev1[h]) && near(t0.other[h], o.other[h])), "7. nothing set: 4(A)(5) and 4(B)(1) as GSTR.threeBm (Kappa's 17(5) bill in both: " + f(t0.rev1) + ")");
  ok(line("K/1").e.el === "ineligible" && line("K/1").defE === "ineligible" && line("B/7").e.el === "eligible", "Kappa (17(5) in Tally): Ineligible as the books have it; Beta: Eligible");
  ITCF.setElig(reg, line("B/7"), "ineligible");
  let t = T("202604");
  ok(near(tax(t.other), tax(t0.other)) && near(tax(t.rev1) - tax(t0.rev1), 3600) && near(tax(t.netItc) - tax(t0.netItc), -3600), "Beta marked Ineligible 17(5): in 4(A)(5) still, reversed in 4(B)(1): 4(C) - 3,600");
  ITCF.setElig(reg, line("K/1"), "eligible");
  t = T("202604");
  ok(near(tax(t.rev1) - tax(t0.rev1), 3600 - 360), "Kappa marked Eligible: its 360 no longer reversed (4(B)(1) " + f(t.rev1) + ")");
  ITCF.setElig(reg, line("K/1"), "notours");
  t = T("202604");
  ok(near(tax(t.other) - tax(t0.other), -360) && near(tax(t.rev1) - tax(t0.rev1), 3600 - 360), "Kappa marked Not ours: out of 4(A)(5) and no longer reversed");
  ok(line("K/1").e.el === "notours" && ctx.S.books.itcDec[reg + "|" + line("K/1").key].el === "notours", "kept with the line (itcDec el)");
  ITCF.setElig(reg, line("E/1"), "notours");
  ok(!inMonth("202605", "E/1"), "Echo marked Not ours: not carried forward");
  ITCF.setElig(reg, line("E/1"), "eligible"); ITCF.setElig(reg, line("K/1"), "ineligible"); ITCF.setElig(reg, line("B/7"), "eligible");
  t = T("202604");
  ok(H.every((h) => near(t.rev1[h], o.rev1[h]) && near(t.other[h], o.other[h])) && !ctx.S.books.itcDec[reg + "|" + line("K/1").key].el, "set back as the books have it: as GSTR.threeBm, the override cleared");
  // the Excel: eligibility from the 2B sheet and from the input register; the same field changed differently in both refused
  const d7 = ITCF.excelData(reg, "202604"), rk = (no) => d7.rows.find((y) => (y.no || y.bookNo) === no).key;
  ok(d7.rows.find((y) => y.no === "K/1").elig === "Ineligible 17(5)" && d7.inreg.find((y) => y.no === "K/1").key && d7.inreg.find((y) => y.no === "K/1").itc === "Take now", "the Excel's data: Eligible? on the 2B line and on the input register's bill");
  const y0 = d7.rows.map((y) => ({key: y.key, dec: y.dec, takeIn: y.takeIn, note: y.note, elig: y.elig}));
  const ir = d7.inreg.filter((y) => y.key).map((y) => ({key: y.key, elig: y.elig, itc: y.itc, takeIn: y.takeIn, note: y.note, x: {elig: y.elig, itc: y.itc, takeIn: y.takeIn, note: y.note}, no: y.no}));
  y0.find((y) => y.key === rk("D/9")).elig = "Ineligible 17(5)";
  ir.find((y) => y.no === "K/1").elig = "Eligible";
  ir.find((y) => y.no === "E/1").itc = "Take now";
  const pv = ITCF.preview(reg, "202604", {rows: y0, inreg: ir, adj: d7.adj});
  ok(pv.eligs.length === 2 && pv.changes.length === 1 && pv.changes[0].to.code === "booksnow" && pv.fields.length === 3 && !pv.refused.length, "preview: Delta Ineligible (2B sheet), Kappa Eligible and Echo Take now (input register): 3 fields (" + pv.fields.map((c) => c.r.no || c.r.bookNo).join(",") + ")");
  const ir2 = JSON.parse(JSON.stringify(ir)); ir2.find((y) => y.no === "D/9").elig = "Not ours";
  const pv2 = ITCF.preview(reg, "202604", {rows: y0, inreg: ir2, adj: d7.adj});
  ok(pv2.refused.some((x) => /changed differently in the 2B reconciliation and the input register/.test(x.why)), "the same line's eligibility changed differently in both sheets: refused (" + pv2.refused.map((x) => x.why).join("; ") + ")");
  const before = T("202604");
  ITCF.applyImport(reg, "202604", pv);
  t = T("202604");
  ok(line("D/9").e.el === "ineligible" && line("K/1").e.el === "eligible" && line("E/1").e.code === "booksnow", "Apply: the eligibilities and the decision are FinCom's");
  ok(near(tax(t.rev1) - tax(before.rev1), 4500 - 360) && near(tax(t.other) - tax(before.other), 900), "and 3B: 4(B)(1) + 4,500 (Delta) - 360 (Kappa); 4(A)(5) + 900 (Echo)");
}
console.log(fails ? "\n" + fails + " FAILED" : "\nall ok"); process.exit(fails ? 1 : 0);
