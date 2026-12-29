// node tests/run_gst_bulkfix.mjs - GST bulk fix "in FinCom" (next-bulkfix-1229; the owner: "it should work even without
// sending to tally and our ml system should study this and don't show this type of mistake again").
// On made-up books (tests/gst_cloud_world.js, Delhi 07), through the cloud's own engine (server/gst-run/engine.js) and the
// shared GSTR-3B engine (server/_shared/gst3b.js):
//   - a sale to a 09 GSTIN booked with CGST + SGST is flagged; FinCom's tax-type correction (b.gstPosFix[id].tax) makes the
//     return take IGST of the same total: GSTR-1 and 3B's tax totals unchanged, the check no longer flags it, the row says
//     what Tally still holds; the other way (IGST within Delhi -> CGST + SGST half each) too;
//   - the entry changed in Tally since (its tax not what was fixed): the correction is not applied and the row says so;
//   - a place of supply set over Tally's (pos + over): used while Tally still says what it said, Tally's again once changed;
//   - the rules (app/src/lib/gstFixLearn.js): classify (auto / choice / manual with the legal guards), learnt and its 98%,
//     autoOk only with the owner's switch, learntPos, the example's shape.
// Made-up names only; nothing real is read.
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..");
process.env.TZ = process.env.TZ || "Asia/Kolkata";
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const { world } = require("./gst_cloud_world.js");
const eng = await import(path.join(ROOT, "server", "gst-run", "engine.js"));
const E = await import(path.join(ROOT, "server", "_shared", "gst3b.js"));
const L = await import(path.join(ROOT, "app", "src", "lib", "gstFixLearn.js"));

const w = world({ seed: 7 });
globalThis.S = { books: null, coId: "c1", companies: { c1: Object.assign({}, w.co, { id: "c1" }) }, sales: { cid: "c1", list: [] } };
globalThis.CO = (c) => S.companies[c || S.coId];
const b = eng.books({ client: "c1", co: w.co, book: w.book, heads: w.heads, lines: w.lines, bills: w.bills, ledgers: w.ledgers, groups: w.groups, items: [], sales: [] });
S.books = b;
const YM = "202603", REG = "07";
const sales = b.vouchers.filter((v) => v.type === "Sales" && v.date.slice(0, 6) === YM);
const cop = sales.find((v) => v.party === "Copperleaf Hotels"), birch = sales.find((v) => v.party === "Birchwood Retail");
const r2 = (x) => Math.round(x * 100) / 100;
const row = (v) => E.GSTR.outward(YM, REG).find((r) => r.id === v.id);
// (the check itself, src/js/12 GSTR.checks: "Tax type that does not match the place of supply" = outward rows posBad, not NIL)
const flagged = () => E.GSTR.outward(YM, REG).filter((r) => r.posBad && r.kind !== "NIL").map((r) => r.id);
const tot = () => E.GSTR.outward(YM, REG).reduce((a, r) => ({ i: r2(a.i + r.igst), c: r2(a.c + r.cgst + r.sgst) }), { i: 0, c: 0 });

ok(cop && birch && flagged().length === 0, "the made-up March: a 09 sale (Copperleaf) and a 07 sale (Birchwood), nothing flagged");
const t0 = tot();
// Copperleaf's IGST booked as CGST + SGST (the mistake)
const ig = cop.ent.find((e) => e.l === "Output IGST"), half = r2(ig.a / 2);
cop.ent = cop.ent.filter((e) => e !== ig).concat([{ l: "Output CGST", a: half, r: null }, { l: "Output SGST", a: r2(ig.a - half), r: null }]);
let R = row(cop);
ok(R.posBad && flagged().includes(cop.id), "CGST + SGST on a sale to a 09 GSTIN is flagged (" + JSON.stringify({ c: R.cgst, s: R.sgst, i: R.igst }) + ")");
const c1 = L.classify(R, { own: REG, gstin: R.gstin, tally: E.GSTR.posCode(R.posTally) });
ok(c1.cls === "auto" && c1.kind === "tax" && c1.to === "igst", "classify: the GSTIN gives the state, the tax is wrong -> IGST (" + JSON.stringify(c1) + ")");
const tBad = tot();
b.gstPosFix = { [cop.id]: { tax: { to: "igst", was: [R.igst, R.cgst, R.sgst], alt: cop.alt, pos: cop.pos || "", gstin: cop.gstin || "", by: "a@b.c", at: "2026-12-29T10:00:00Z" } } };
R = row(cop);
ok(R.igst === r2(ig.a) && R.cgst === 0 && R.sgst === 0 && !R.posBad, "fixed in FinCom: the return takes IGST " + R.igst + " (CGST/SGST 0), not flagged");
ok(R.taxFixed === "igst" && R.taxTally && r2(R.taxTally.CGST + R.taxTally.SGST) === r2(ig.a), "the row says Tally still holds CGST + SGST " + JSON.stringify(R.taxTally));
ok(!flagged().includes(cop.id), "the check no longer lists it");
const t1 = tot();
ok(r2(t1.i + t1.c) === r2(tBad.i + tBad.c) && t1.i === t0.i && t1.c === t0.c, "outward tax total unchanged (" + JSON.stringify([t0, tBad, t1]) + ")");
ok((R.parts || []).every((p) => !p.cgst && !p.sgst) && r2((R.parts || []).reduce((a, p) => a + p.igst, 0)) === R.igst, "GSTR-1's rate lines (parts) carry IGST too");
const tb = E.GSTR.threeB(YM, REG);
ok(tb && JSON.stringify(tb).length > 0, "GSTR-3B works the month out with the correction");
// changed in Tally since: the tax is no longer what was fixed
const cg = cop.ent.find((e) => e.l === "Output CGST"); cg.a = r2(cg.a + 1);
R = row(cop);
ok(R.taxStale === "igst" && !R.taxFixed && R.cgst > 0 && R.posBad, "the entry changed in Tally since: the correction is not applied, checked afresh, said so");
cg.a = r2(cg.a - 1);
ok(row(cop).taxFixed === "igst", "back as it was fixed: applied again");
// the same amounts but altered in Tally since (alter id), or its place of supply / party GSTIN changed: a re-check, not the fix
const alt0 = cop.alt; cop.alt = String(alt0) + "9";
R = row(cop); ok(R.taxStale === "igst" && !R.taxFixed && R.posBad, "altered in Tally since (alter id " + cop.alt + "): the fix is not used, checked afresh");
cop.alt = alt0;
const pos0 = cop.pos; cop.pos = "Haryana";
R = row(cop); ok(R.taxStale === "igst" && !R.taxFixed, "its place of supply changed in Tally since: the fix is not used");
cop.pos = pos0;
const g0 = cop.gstin; cop.gstin = "06AABCH1234M1Z5";
R = row(cop); ok(R.taxStale === "igst" && !R.taxFixed, "its party GSTIN changed since: the fix is not used");
cop.gstin = g0;
ok(row(cop).taxFixed === "igst", "all back as at fix time: applied again");
// the other way: IGST within Delhi -> CGST + SGST half each
const bc = birch.ent.find((e) => e.l === "Output CGST"), bs = birch.ent.find((e) => e.l === "Output SGST"), bt = r2(bc.a + bs.a);
birch.ent = birch.ent.filter((e) => e !== bc && e !== bs).concat([{ l: "Output IGST", a: bt, r: null }]);
R = row(birch);
ok(R.posBad, "IGST on a sale to a 07 GSTIN is flagged");
const c2 = L.classify(R, { own: REG, gstin: R.gstin, tally: E.GSTR.posCode(R.posTally) });
ok(c2.cls === "auto" && c2.kind === "tax" && c2.to === "cs", "classify -> CGST + SGST (" + JSON.stringify(c2) + ")");
b.gstPosFix[birch.id] = { tax: { to: "cs", was: [R.igst, R.cgst, R.sgst], alt: birch.alt, pos: birch.pos || "", gstin: birch.gstin || "" } };
R = row(birch);
ok(R.igst === 0 && r2(R.cgst + R.sgst) === bt && Math.abs(R.cgst - R.sgst) < 0.011 && !R.posBad, "fixed: CGST " + R.cgst + " + SGST " + R.sgst + " = " + bt);
// a place of supply set over Tally's: CGST + SGST to a 07 GSTIN, Tally says Uttar Pradesh
delete b.gstPosFix[birch.id];
birch.ent = birch.ent.filter((e) => e.l !== "Output IGST").concat([bc, bs]); birch.pos = "Uttar Pradesh";
R = row(birch);
const c3 = L.classify(R, { own: REG, gstin: R.gstin, tally: E.GSTR.posCode(R.posTally) });
ok(R.posBad && c3.cls === "auto" && c3.kind === "pos" && c3.pos === "07" && c3.over === "09", "CGST + SGST, GSTIN 07, Tally's place of supply 09: the place of supply is wrong -> 07 (" + JSON.stringify(c3) + ")");
b.gstPosFix[birch.id] = { pos: "07", over: "09", by: "a@b.c", at: "x" };
R = row(birch);
ok(!R.posBad && R.posFrom === "fincom" && R.posCode === "07", "FinCom's place of supply used over Tally's while Tally still says 09");
birch.pos = "Haryana";
R = row(birch);
ok(R.posFrom === "tally" && R.posCode === "06" && R.posBad, "Tally's place of supply changed since (06): Tally's again, checked afresh");
const oldPos = { pos: "27", by: "x" }; b.gstPosFix[birch.id] = oldPos; birch.pos = "Delhi";
ok(row(birch).posFrom === "tally", "a place of supply without over (Place of supply missing) never wins over Tally's, as before");

// ---- the rules
const m = (o) => L.classify({ igst: 0, cgst: 9, sgst: 9, posCode: "07" }, Object.assign({ own: "07", gstin: "09AACCC5521M1Z8", tally: "07" }, o));
ok(m({ filed: true }).cls === "manual" && /filed/.test(m({ filed: true }).why), "a filed month stays manual, with the reason");
ok(m({ irn: "abc" }).cls === "manual" && /IRN/.test(m({ irn: "abc" }).why), "an e-invoice (IRN) stays manual");
ok(m({ late: true }).cls === "manual" && /30 November/.test(m({ late: true }).why), "a late credit note stays manual");
ok(L.classify({ igst: 5, cgst: 9, sgst: 9 }, { own: "07" }).cls === "manual", "both IGST and CGST + SGST: manual");
const ch = L.classify({ igst: 0, cgst: 9, sgst: 9, posCode: "27" }, { own: "07", gstin: "", tally: "27" });
ok(ch.cls === "choice" && ch.taxTo === "igst" && ch.posTo === "07", "no GSTIN: a choice (tax -> IGST, or place of supply -> 07) " + JSON.stringify(ch));
const ch2 = L.classify({ igst: 18, cgst: 0, sgst: 0, posCode: "07" }, { own: "07", gstin: "", tally: "07" });
ok(ch2.cls === "choice" && ch2.taxTo === "cs" && ch2.posTo === "", "no GSTIN, IGST with Delhi: tax -> CGST + SGST, or a state to pick " + JSON.stringify(ch2));
ok(L.taxText({ igst: 0, cgst: 76.2, sgst: 76.2 }, 18) === "CGST 9% ₹76.20 + SGST 9% ₹76.20" && L.taxText(L.taxAfter({ cgst: 76.2, sgst: 76.2 }, "igst"), 18) === "IGST 18% ₹152.40", "before -> after text");
// odd paise: halves rounded on the absolute value, per rate line, the invoice the sum of its lines; an odd paisa goes to
// CGST on a line's first odd split, SGST on the next, and so on (so CGST and SGST differ by at most 1 paisa per invoice)
const tf = (id, tax, parts) => { b.gstPosFix[id] = { tax: { to: "cs", was: [tax[0], tax[1], tax[2]], alt: "", pos: "", gstin: "" } };
  return E.GSTR.taxFix({ id, alt: "", pos: "", gstin: "" }, { tax: { IGST: tax[0], CGST: tax[1], SGST: tax[2] }, parts }); };
let F = tf("odd-1", [152.41, 0, 0], [{ rate: 18, igst: 152.41, cgst: 0, sgst: 0 }]);
ok(F.tax.CGST === 76.21 && F.tax.SGST === 76.2 && F.parts[0].cgst === 76.21 && F.parts[0].sgst === 76.2, "152.41 -> CGST 76.21 + SGST 76.20 (" + JSON.stringify(F.tax) + ")");
const Fc = tf("odd-2", [-152.41, 0, 0], [{ rate: 18, igst: -152.41, cgst: 0, sgst: 0 }]);
ok(Fc.tax.CGST === -76.21 && Fc.tax.SGST === -76.2 && r2(F.tax.CGST + Fc.tax.CGST) === 0 && r2(F.tax.SGST + Fc.tax.SGST) === 0, "its full credit note -152.41 -> -76.21 / -76.20: the two net to 0 / 0");
F = tf("odd-3", [100.05, 0, 0], [{ rate: 5, igst: 0.01, cgst: 0, sgst: 0 }, { rate: 12, igst: 0.01, cgst: 0, sgst: 0 }, { rate: 18, igst: 100.03, cgst: 0, sgst: 0 }]);
const sc = r2(F.parts.reduce((a, p) => a + p.cgst, 0)), ss = r2(F.parts.reduce((a, p) => a + p.sgst, 0));
ok(JSON.stringify(F.parts.map((p) => [p.cgst, p.sgst])) === "[[0.01,0],[0,0.01],[50.02,50.01]]" && F.tax.CGST === sc && F.tax.SGST === ss && sc === 50.03 && ss === 50.02 && r2(sc + ss) === 100.05,
  "lines 0.01 / 0.01 / 100.03: per line, invoice = sum of lines, CGST " + sc + " SGST " + ss + " (" + JSON.stringify(F.parts.map((p) => [p.cgst, p.sgst])) + ")");
F = tf("odd-4", [100.05, 0, 0], []);
ok(F.tax.CGST === 50.03 && F.tax.SGST === 50.02, "no rate lines: the invoice split alone");
const A = L.taxAfter({ igst: 100.05 }, "cs", [{ igst: 0.01 }, { igst: 0.01 }, { igst: 100.03 }]), A1 = L.taxAfter({ igst: -152.41 }, "cs");
ok(A.cgst === 50.03 && A.sgst === 50.02 && A1.cgst === -76.21 && A1.sgst === -76.2, "taxAfter (the preview) splits the same way " + JSON.stringify([A, A1]));
["odd-1", "odd-2", "odd-3", "odd-4"].forEach((k) => delete b.gstPosFix[k]);
// learning: the party's past fixes, people's only
const byId = new Map(), fx = {};
for (let i = 0; i < 60; i++) { byId.set("v" + i, { id: "v" + i, party: i < 50 ? "Walk-in Pune" : "Other" }); }
for (let i = 0; i < 3; i++) fx["v" + i] = { pos: "27", over: "07" };
let l = L.learnt(fx, byId, "Walk-in Pune");
ok(l && l.key === "pos:27" && l.n === 3 && l.p < L.SURE, "3 fixes alike: learnt pos:27, " + Math.round(l.p * 100) + "% (below 98%: offered, never applied by itself)");
ok(L.learntChoice(l, ch2) && L.learntChoice(l, ch2).pick === "pos" && L.learntChoice(l, ch2).pos === "27", "offered as the same fix as last time on an IGST sale with no GSTIN");
ok(L.learntChoice(l, ch) === null, "not offered where it cannot fit (CGST + SGST charged: the place of supply can only be 07)");
for (let i = 3; i < 48; i++) fx["v" + i] = { pos: "27", over: "07" };
l = L.learnt(fx, byId, "Walk-in Pune");
ok(l.n === 48 && l.p >= L.SURE, "48 alike, none other: " + (l.p * 100).toFixed(1) + "%");
ok(!L.autoOk({ gstAutofix: false }, l, ch2) && L.autoOk({ gstAutofix: true }, l, ch2), "applied by itself only with the owner's GST switch on");
ok(!L.autoOk({ mlAutofill: true }, l, ch2), "the bank's switch (mlAutofill) does not turn it on");
ok(!L.autoOk({ gstAutofix: true }, l, ch2, { noAuto: true }) && L.autoOk({ gstAutofix: true }, l, ch2, {}), "an entry whose automatic fix was undone (noAuto) is never fixed by itself again");
ok(L.learntPos(fx, byId, "Walk-in Pune", { gstAutofix: true }) === "27" && L.learntPos(fx, byId, "Walk-in Pune", { mlAutofill: true }) === "" && L.learntPos(fx, byId, "Walk-in Pune", {}) === "", "learntPos for FinCom's new sales: 27, only with the GST switch");
fx.v48 = { tax: { to: "igst" } }; fx.v49 = { pos: "27", over: "07", auto: true };
l = L.learnt(fx, byId, "Walk-in Pune");
ok(l.n === 48 && l.all === 49 && l.p < L.SURE, "one other fix (and FinCom's own not counted): below 98% again (" + (l.p * 100).toFixed(1) + "%)");
const ex = L.example({ eid: "gfx", cid: "c1", id: "g-1", event: "confirm", label: "tax:igst", suggested: "tax:igst", party: "P", gs: "09", own: "07", amt: 100 });
ok(ex.task === "gst_fix" && ex.item_ref === "entry:g-1" && ex.is_human && ex.features.gstin_state === "09", "the example's shape (task gst_fix, per client)");
if (fails) { console.log(fails + " failed"); process.exit(1); }
console.log("all passed");
