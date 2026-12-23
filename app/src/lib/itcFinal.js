// Final credit for 3B (next-itc-simple, the owner, 24-Oct-2026: "one main tab should be Final credit taking into 3B ..
// option to increase or decrease like TDS add deduction or remove"). The ITC that goes into GSTR-3B table 4 for a month,
// built from the decision on each line of the 2B reconciliation (app/src/lib/itcSync.js, ITCDec) and the adjustments typed
// here. GSTR.threeBm (src/js/12) is wrapped below, so the GSTR-3B screen, its JSON, the carried credit and this tab read
// ONE figure. In the main bundle (not the GST screen's file): the 3B is worked out on other pages too.
//
// THE LINES (ITCF.rows): every document GST2B.run (src/js/11) pairs or leaves over, for a registration:
//   pair   in the books and in 2B (matched, amounts differ, or a probable match)
//   books  in the books, not in 2B          2b   in 2B, not in the books          rej   rejected in IMS
// A line whose tax is not this kind of credit (reverse charge, imports, tax booked as ineligible, a bill on the held
// ledger, a note we issued, credit 2B says is not available) is "fixed": shown, nothing it decides changes 3B.
// Each other line carries, by head (IGST, CGST, SGST, cess):
//   booksBy[ym]  its tax in the books in that month (signed: a note less)       full   all of it
//   lower        the lower of the books and 2B (amounts differ: the excess waits, section 16(2)(aa))
//   laterAmt     what "Take in a later month" takes (all of it for a bill booked before its 2B month, else the lower)
//   def, defAmt  the month and amount FinCom takes it in when nothing is decided: as GSTR.threeBm always did (bills not
//                in 2B held back; booked earlier and in a later 2B taken then; a supplier's credit note in 2B taken off;
//                rejected in IMS not taken)
// THE MONTH (ITCF.credit): a line's credit month C and amount from its decision:
//   none, follow, correct (in 2B)   def, defAmt          now        the month chosen (else its own), lower
//   booksnow                         the month, full      later      the month picked (else, in 2B, def), laterAmt
//   follow, correct (not in 2B), reverse, book: no month (the credit is not taken; the line carries forward)
// and its effect on 4(A)(5) of month M is (C == M ? amount : 0) - booksBy[M]: the books' tax of M is in 4(A)(5) already.
// 4(A)(5) = the books' input tax of M (not imports or reverse charge) + every line's effect + reclaimed (4(D)(1)) +
// adjustments. The same rule is written as formulas in the Excel (screens/gst/itcExcel.js), so the workbook recalculates
// to the same figures; tests/run_itc_final.js checks the rule and that with nothing decided 3B is as before.
//
// ADJUSTMENTS: S.books.itcAdj[id] = {reg, ym, line (4A1 4A2 4A3 4A5 4B1 4B2 4D2), head, amt (+ or -), reason, by, at,
// log, deleted?: {by, at, reason}} (one of BOOKS_KEYS; taken out = kept, marked deleted, like TDS's added deductions).
import { ITCDec, DECS, DEC_LABEL } from "./itcSync.js";
// ITCLock (Take now's month, the filed months' check): its own src/js file, out of legacy.js (next-zero-exceptions, size)
import "../../../src/js/47-itc-lock.js";

const H = ["igst", "cgst", "sgst", "cess"];
export const HEADS = [["igst", "IGST"], ["cgst", "CGST"], ["sgst", "SGST"], ["cess", "Cess"]];
export const LINES = [["4A1", "4(A)(1) Import of goods"], ["4A2", "4(A)(2) Import of services"], ["4A3", "4(A)(3) Inward supplies on reverse charge"], ["4A4", "4(A)(4) Inward supplies from ISD"], ["4A5", "4(A)(5) All other ITC"],
  ["4B1", "4(B)(1) Reversed: rules 38, 42, 43 and section 17(5)"], ["4B2", "4(B)(2) Reversed: others"], ["4D2", "4(D)(2) Ineligible ITC"]];
export const LINE_LABEL = Object.fromEntries(LINES);
export const CHIPS = [["matched", "Matched"], ["books", "In books, not in 2B"], ["2b", "In 2B, not in books"], ["diff", "Amount differs"], ["ims", "Rejected/Pending in IMS"], ["cf", "Carried forward"]];
const z = () => ({ igst: 0, cgst: 0, sgst: 0, cess: 0 });
const N = (v) => (typeof num === "function" ? num(v) : +v || 0);
const R = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const add = (o, x, f = 1) => { H.forEach((k) => { o[k] = R(o[k] + N((x || {})[k]) * f); }); return o; };
const sub = (a, c) => { const o = z(); H.forEach((k) => { o[k] = R(N(a && a[k]) - N(c && c[k])); }); return o; };
const tot = (o) => R(H.reduce((a, k) => a + N((o || {})[k]), 0));
const nz = (o) => !!o && H.some((k) => Math.abs(N(o[k])) >= 0.005);
const heads = (x, f = 1) => add(z(), x, f);
const bkey = (d) => "B|" + (d.gstin || d.party) + "|" + d.noN + "|" + d.dir;
const pkey = (p) => "P|" + p.gstin + "|" + p.noN + "|" + p.dir;
// which decisions a line may take. Review of 2ba5ac184: a supplier's credit note (cn) always reduces the credit in the
// month it is taken (Take now, or a later month: never reversed, held or ineligible); a line 2B says is not available (na:
// 16(4), place of supply) is never claimed (it is in 4(D)(2)). CN0, allow0: the lists before, for the months filed (credit)
const ALLOW = { pair: ["now", "later", "booksnow", "follow", "correct", "reverse"], books: ["now", "booksnow", "later", "follow", "correct", "reverse"],
  "2b": ["now", "later", "follow", "correct", "reverse", "book"], cn: ["now", "later"], na: ["follow", "correct", "reverse"], rej: ["now", "follow", "correct", "reverse"], fixed: ["follow", "correct"] };
const CN0 = ["now", "reverse", "follow"];
// why a decision is not a choice for the line, in words
export const NOTE_WHY = "a credit note always reduces the credit in the month it is taken: it cannot be ineligible or reversed (choose Take now, or a later month)";
export const NA_WHY = "2B says this credit is not available (section 16(4) or place of supply): it cannot be claimed, it stays in 4(D)(2)";
export const BLK_WHY = "Tally marks this bill as blocked credit (17(5)): it stays in 4(A) and is reversed in 4(B)(1); only Take now (to claim it anyway) or FinCom's proposal";
export const whyNot = (r, code) => (r.cn ? NOTE_WHY : r.na ? NA_WHY : r.blk ? BLK_WHY : (DEC_LABEL[code] || code) + " is not a choice for this line");
const who = () => { try { return (Cloud.st && Cloud.st.email) || ((Cloud.sess && Cloud.sess()) || {}).email || ""; } catch (e) { return ""; } };
const lab = (ym) => (ym && typeof GSTR === "object" ? GSTR.label(ym) : ym || "");

// ---------- the lines of a registration
function build(reg) {
  const b = S.books || {}, res = GST2B.run(reg), choice = ((b.itcBasis || {})[reg || ""]) || "2b";
  const loaded = new Set(GST2B.all2b(reg).map((t) => t.ym)), on = (ym) => !!reg && choice === "2b" && loaded.has(ym);
  const vById = new Map((b.vouchers || []).map((v) => [v.id, v]));
  const imp = (d) => { const v = vById.get(d.id); return !!(v && Books.isImport(v)); };
  const claim = (d) => d.dir > 0 && !d.rcm && !d.ineligible && !d.held && !imp(d);
  const why = (d) => (d.rcm ? "reverse charge: 4(A)(3)" : imp(d) ? "import: 4(A)(1)" : d.ineligible ? "booked as ineligible" : d.held ? "on the held ledger: taken when moved" : d.dir < 0 ? "note: credit already reduced" : "");
  const rows = [];
  const money = (r, docs) => { r.booksBy = {}; docs.forEach((d) => { const ym = d.eb || d.ym; r.booksBy[ym] = add(r.booksBy[ym] || z(), d, d.dir || 1); }); };
  res.pairs.forEach((x) => {
    const p = x.p, d0 = x.books[0], docs = x.books.filter(claim);
    const r = { key: bkey(d0), alt: [pkey(p), "D|" + p.gstin + "|" + p.noN + "|" + p.dir], tagKeys: [p.key].concat(x.books.map((d) => d.id)), kind: "pair", status: x.status, x, p, docs: x.books,
      party: p.party || d0.party, gstin: p.gstin || d0.gstin, no: p.no, bookNo: x.books.map((d) => d.no).join(", "), voucher: x.books.map((d) => d.voucher).join(", "), date: p.date || d0.date,
      tm: p.ym, bm: d0.ym, ims: p.ims, issues: x.issues, bTax: x.books.reduce((a, d) => add(a, d, d.dir || 1), z()), pTax: heads(p, p.dir || 1) };
    if (!docs.length) { r.fixed = why(d0) || "nothing to take"; rows.push(r); return; }
    // next-fix-audit-gst: 2B says "ITC not available" (itcavl N: section 16(4), place of supply): not taken, as GSTR.threeBm
    // holds it: in the month booked on the 2B basis, else in the month of the 2B that says so (as a bill rejected in IMS)
    if (p.itcavl === "N" && !p.rej) {
      const nd = docs.map((d) => Object.assign({}, d, { eb: on(d.ym) ? d.ym : p.ym > d.ym && on(p.ym) ? p.ym : "" })).filter((d) => d.eb);
      if (!nd.length) { r.fixed = "2B: credit not available; taken as booked (no 2B for its month)"; rows.push(r); return; }
      money(r, nd); r.bm = nd[0].eb; r.na = "2B: credit not available, 4(D)(2)";
      r.full = r.lower = r.laterAmt = r.defAmt = nd.reduce((a, d) => add(a, d), z()); r.def = r.def2 = "";
      rows.push(r); return;
    }
    r.bm = docs[0].ym; money(r, docs);
    const full = docs.reduce((a, d) => add(a, d), z());
    let lower = full;
    // amounts differ: the lower of Tally and 2B is taken, the excess waits (as GSTR.threeBm: on the 2B basis only)
    if (x.status === "diff" && on(r.bm)) {
      const bt = tot(full), pt = tot(p), ex = R(bt - pt);
      if (ex >= 1 && bt > 0) { const f = ex / bt; lower = z(); docs.forEach((d) => H.forEach((k) => { lower[k] = R(lower[k] + N(d[k]) - R(N(d[k]) * f)); })); }
    }
    r.full = full; r.lower = lower;
    r.def = p.ym > r.bm && on(r.bm) ? p.ym : r.bm;
    r.defAmt = r.def === r.bm ? lower : full;
    r.laterAmt = p.ym > r.bm ? full : lower;
    // the GST rate (the owner, 24-Oct-2026: "if charged 5% then no ITC, if charged 18% then full ITC"): the books' own
    // (GST2B.bookDocs), else 2B's; at 5% for a no-ITC service named in the books (svc5: a tour operator, a hotel room..)
    // the credit is not taken unless decided (5% goods carry ITC); none: unknown
    r.def2 = r.def;
    const rate = (docs.find((d) => d.gstRate) || {}).gstRate || (docs.some((d) => d.ru) ? GST2B.rateOf(p) : 0);
    // 7.5% (residential real estate) carries no ITC whatever the bill says
    const nd = docs.find((d) => d.noItc) || (Math.abs(rate - 5) < 0.01 && docs.find((d) => d.ru && d.svc5)) || (Math.abs(rate - 7.5) < 0.01 && { noItc: "7.5% real estate rate: no ITC" });
    if (nd) { r.noItc = nd.noItc || "5% " + nd.svc5 + ": no ITC"; r.def = ""; }
    else if (docs.some((d) => d.ru) && !rate) { r.rateUnknown = true; r.def = r.def2 = ""; }   // not taken until the rate is known (decided)
    rows.push(r);
  });
  // (next-gst-isd: a document of a year with no 2B that nothing matched, res.noYear; shown as before, "2B not brought in",
  // in the books' order with the rest, as before: review of aba40df57, L4)
  const unB = new Set(res.onlyBooks.concat(res.noYear || []));
  (res.noYear && res.noYear.length && res.books ? res.books.filter((d) => unB.has(d)) : res.onlyBooks).forEach((d) => {
    const r = { key: bkey(d), alt: [], tagKeys: [d.id], kind: "books", docs: [d], party: d.party, gstin: d.gstin, bookNo: d.no, voucher: d.voucher, date: d.date, bm: d.ym, bTax: heads(d, d.dir || 1),
      nob: !loaded.has(d.ym) };
    if (!claim(d)) { r.fixed = why(d); rows.push(r); return; }
    money(r, [d]); r.full = r.lower = r.laterAmt = r.defAmt = heads(d); r.def = r.def2 = on(d.ym) ? "" : d.ym;
    if (d.noItc) { r.noItc = d.noItc; r.def = ""; } else if (d.ru) r.rateUnknown = true;
    rows.push(r);
  });
  res.only2b.forEach((p) => {
    const r = { key: pkey(p), alt: [], tagKeys: [p.key], kind: "2b", p, party: p.party, gstin: p.gstin, no: p.no, date: p.date, tm: p.ym, ims: p.ims, pTax: heads(p, p.dir || 1), cn: p.dir < 0 };
    if (p.itcavl === "N") r.fixed = "2B: credit not available, 4(D)(2)";
    else if (p.sec === "impg" || p.sec === "impgsez") r.fixed = "import: credit through the bill of entry in the books, 4(A)(1)";
    else if (p.rcm && p.dir > 0) r.fixed = "reverse charge: credit through the books, 4(A)(3)";
    if (r.fixed) { rows.push(r); return; }
    r.booksBy = {}; r.full = r.lower = r.laterAmt = r.defAmt = heads(p, p.dir || 1);
    r.def = r.def2 = p.dir < 0 && on(p.ym) ? p.ym : "";
    rows.push(r);
  });
  (res.rejected || []).forEach((x) => {
    const p = x.p;
    const r = { key: "R|" + p.key, alt: [], tagKeys: [p.key], kind: "rej", p, x, docs: x.books, party: p.party || (x.books[0] || {}).party, gstin: p.gstin, no: p.no, bookNo: x.books.map((d) => d.no).join(", "),
      voucher: x.books.map((d) => d.voucher).join(", "), date: p.date, tm: p.ym, bm: (x.books[0] || {}).ym, ims: "R", remarks: p.remarks || "", pTax: heads(p, p.dir || 1), bTax: x.books.reduce((a, d) => add(a, d, d.dir || 1), z()) };
    // as GSTR.threeBm: no credit in the month booked (on the 2B basis), else in the month of the 2B that shows the rejection
    const docs = x.books.filter((d) => !d.rcm && !d.ineligible && !d.held).map((d) => Object.assign({}, d, { eb: on(d.ym) ? d.ym : p.ym > d.ym && on(p.ym) ? p.ym : "" })).filter((d) => d.eb);
    if (!docs.length) { r.fixed = x.books.length ? "taken as booked (no 2B for its month)" : "rejected in IMS, not in the books: no credit"; rows.push(r); return; }
    money(r, docs); r.bm = docs[0].eb;
    r.full = r.lower = r.laterAmt = r.defAmt = docs.reduce((a, d) => add(a, d, d.dir || 1), z()); r.def = r.def2 = "";
    rows.push(r);
  });
  // two bills of one supplier with the same number (review of 2ba5ac184): each its own line, its key with its date (and
  // its first document, if that is the same too); the key they shared stays one to read (oldKey: decisions kept before)
  const kc = new Map(); rows.forEach((r) => kc.set(r.key, (kc.get(r.key) || 0) + 1));
  const dk = new Map(); rows.forEach((r) => { if (kc.get(r.key) < 2) return; r.oldKey = r.key; r.alt = [r.key].concat(r.alt); r.key += "|" + (r.date || ""); dk.set(r.key, (dk.get(r.key) || 0) + 1); });
  rows.forEach((r) => { if (dk.get(r.key) > 1) r.key += "|" + r.tagKeys[0]; });
  // (review of 07b49152e) every line also reads its key with its date, and with its date and first document: a decision
  // kept while a twin was there is read when the twin is gone, and the other way (each kept with its bill's date, dt:
  // itcSync.js, so a later twin never inherits it)
  rows.forEach((r) => { const d = (r.oldKey || r.key) + "|" + (r.date || ""); [d, d + "|" + r.tagKeys[0]].forEach((k) => { if (k !== r.key && !r.alt.includes(k)) r.alt.push(k); }); });
  // (the third review) a bill's key under its party's name too: one decided before the party's GSTIN was in the books
  rows.forEach((r) => { const d = (r.docs || [])[0]; if (d && d.gstin && d.party) { const k = "B|" + d.party + "|" + d.noN + "|" + d.dir; if (k !== r.key && !r.alt.includes(k)) r.alt.push(k); } });
  rows.forEach((r) => {
    r.reg = reg; r.b2 = choice === "2b";
    r.home = [r.bm, r.tm].filter(Boolean).sort()[0] || ""; r.allow = ALLOW[r.fixed ? "fixed" : r.cn ? "cn" : r.na ? "na" : r.kind];
    r.allow0 = r.cn ? CN0 : r.na ? ALLOW.pair : r.allow;
    // eligibility (next-itc-excel-edit): as the books have it (a bill marked ineligible, section 17(5), in Tally; a 5% tour
    // operator's bill) unless a person says otherwise (ITCDec el: eligible, ineligible, notours); blkBy: what GSTR.threeBm
    // already reverses in 4(B)(1) for the line's bills marked in Tally, month by month
    if (!r.fixed) {
      const bl = (r.docs || []).filter((d) => d.blocked && claim(d));
      r.blkBy = {}; bl.forEach((d) => { r.blkBy[d.ym] = add(r.blkBy[d.ym] || z(), d, d.dir || 1); });
      r.defE = bl.length || r.noItc ? "ineligible" : "eligible";
      // a bill Tally marks as blocked credit (17(5)): in 4(A) and reversed in 4(B)(1), FinCom's proposal; or Take now (to
      // claim it anyway). Reverse, a later month, follow up: no choice (review of 07b49152e)
      if (bl.length) { r.blk = 1; r.allow = r.allow.filter((c) => c === "now" || c === "booksnow"); }
    }
  });
  return { rows, res, loaded, on };
}

// ---------- a line's decision and its credit month
export const ELIG = [["eligible", "Eligible"], ["ineligible", "Ineligible 17(5)"], ["notours", "Not ours"]];
export const ELIG_LABEL = Object.fromEntries(ELIG);
// the line's eligibility: a person's (s.el), else as the books have it (a credit note: never set by a person)
export const eligOf = (r, s, old) => (r.fixed ? "" : (s && ELIG_LABEL[s.el] && (old || !r.cn) ? s.el : r.defE || "eligible"));
// the rules of the review of 2ba5ac184 (ALLOW above; Take now kept on a pair, k, whose 2B match is gone: FinCom's proposal,
// drop; a later month: taken only once the line is in 2B and in the books by then, else pending, hold) never change a
// month whose GSTR-3B is filed: there the line's credit stays as the rules before had it (kept)
const filedM = (reg, m) => !!m && typeof GSTLock === "object" && !!GSTLock.filed && GSTLock.any(reg) && !!GSTLock.filed(reg, m, "r3b");
export function credit(r, s) {
  const c = credit1(r, s);
  if (!c.chg) return c;
  const o = credit1(r, s, 1);
  return [o.C, c.C].some((m) => filedM(r.reg, m)) ? Object.assign(o, { kept: 1 }) : c;
}
function credit1(r, s, old) {
  let d = s && s.d && (old ? r.allow0 || r.allow : r.allow || []).includes(s.d) ? s.d : "", drop = 0;
  let chg = !!(s && s.d && !d && (r.allow0 || []).includes(s.d)) || !!(r.cn && s && s.el);
  if (!old && d === "now" && s.k === "pair" && r.kind !== "pair") { d = ""; chg = true; drop = 1; }
  if (r.fixed) return { code: d, C: "", amt: z(), auto: !d, chg };
  const el = eligOf(r, s, old);
  if (el === "notours") return { code: d, C: "", amt: z(), auto: !d, el, chg };
  if (!d) return { code: "", C: (el === "eligible" ? r.def2 : r.def) || "", amt: r.defAmt, auto: true, el, chg, drop };
  const c = credit0(r, s, d, el === "eligible" ? r.def2 : r.def, old); c.el = el; c.chg = c.chg || chg; return c;
}
function credit0(r, s, d, dm, old) {
  const own = r.bm || r.tm || "";
  if (d === "now") return { code: d, C: (s.ym || own), amt: r.lower };
  if (d === "booksnow") return { code: d, C: (s.ym || own), amt: r.full };
  if (d === "later" && !old && r.cn) return { code: d, C: s.ym || dm || own, amt: r.laterAmt, chg: !s.ym };
  if (d === "later" && !old && s.ym && r.b2 && !(r.tm && r.tm <= s.ym && r.bm && r.bm <= s.ym))
    return { code: d, C: "", amt: z(), chg: true, hold: (!r.tm ? "not in 2B" : !r.bm ? "not in the books" : "in 2B only from " + lab(r.tm)) + ": pending until it is in 2B and the books" };
  if (d === "later") return { code: d, C: s.ym || (r.kind === "pair" ? dm : ""), amt: r.laterAmt };
  if (d === "follow" || d === "correct") return r.kind === "pair" ? { code: d, C: dm, amt: r.defAmt } : { code: d, C: "", amt: z() };
  return { code: d, C: "", amt: z() };
}
// the decision as the screen and the Excel say it in month M: an automatic one in words (Take now in its month, Take in a
// later month for one taken later, Follow up for a bill held for 2B, Book in Tally for a document only in 2B)
export function shown(r, e, M) {
  if (r.fixed) return { code: e.code, ym: "" };
  let code = e.code;
  if (e.auto) code = e.C ? "now" : r.noItc ? "reverse" : r.kind === "books" ? "follow" : r.cn ? "follow" : r.kind === "2b" ? "book" : r.kind === "rej" ? "reverse" : "follow";
  if ((code === "now" || code === "booksnow" || code === "later") && e.C && e.C !== M) return { code: "later", ym: e.C };
  if (code === "later" && !e.C) return { code: "later", ym: "" };
  if (code === "later" && e.C === M) return { code: "now", ym: "" };
  return { code, ym: code === "later" ? e.C : "" };
}
// the line's effect on 4(A)(5) of month M
export function effect(r, e, M) { const o = sub(e.C === M ? e.amt : z(), (r.booksBy || {})[M] || z()); return o; }
// its effect on 4(B)(1): nothing while its eligibility is as the books have it; marked ineligible, the credit it takes in M
// is reversed there; marked eligible or not ours, what GSTR.threeBm reverses for its bills marked in Tally is taken back
export function revEffect(r, e, M) {
  if (r.fixed || !e.el || e.el === r.defE) return z();
  return sub(e.el === "ineligible" && e.C === M ? e.amt : z(), (r.blkBy || {})[M] || z());
}
const isOpen = (r, e) => !r.fixed && !e.C && e.code !== "reverse" && e.el !== "notours" && !(e.auto && r.noItc && e.el !== "eligible");

// ---------- which bill a kept decision is (the third review, of ed4a707cc): a decision is kept under a line's key with the
// bill's fingerprint (fpOf: its documents, ids; its books date, dt; its 2B date, d2; its tax, amt). Under a key one line
// has, it is that line's whatever its date (a date put right in Tally, a bill paired with 2B's date). Under a key two or
// more bills share (one supplier, one invoice number), it is the one bill its fingerprint points to: its documents first,
// then its date (books or 2B), then its amount. A tie, or none: no bill has it, and each says so (amb): nothing inherited
// in silence. owners: decision id -> its line (null: none)
const datesOf = (r) => [r.date, (r.p || {}).date].concat((r.docs || []).map((d) => d.date)).filter(Boolean);
const amtOf = (r) => tot(r.bTax || r.pTax);
export const fpOf = (r) => ({ ids: r.tagKeys.slice(0, 8), dt: ((r.docs || [])[0] || {}).date || r.date || "", d2: (r.p || {}).date || "", amt: amtOf(r) });
const dmy = (d) => (/^\d{8}$/.test(d || "") ? d.slice(6, 8) + "-" + d.slice(4, 6) + "-" + d.slice(0, 4) : d || "");
const inr = (v) => (typeof INR === "object" ? "₹" + INR.format(R(v)) : String(R(v)));
const billW = (r) => (r.no || r.bookNo || "") + " (" + [r.voucher, inr(amtOf(r)), dmy(r.date)].filter(Boolean).join(", ") + ")";
function owners(reg, rows) {
  const mine = ((S.books || {}).itcDec) || {}, by = new Map(), byDoc = new Map(), out = new Map(), pre = (reg || "") + "|";
  rows.forEach((r) => [r.key].concat(r.alt).forEach((k) => { const a = by.get(k); if (!a) by.set(k, [r]); else if (!a.includes(r)) a.push(r); }));
  rows.forEach((r) => r.tagKeys.forEach((t) => { const a = byDoc.get(t); if (!a) byDoc.set(t, [r]); else if (!a.includes(r)) a.push(r); }));
  const flag = (c, x, why) => c.forEach((r) => { const t = Date.parse(x.at || "") || 0; if (!r.amb || r.amb.t < t) r.amb = { why, t }; });
  Object.keys(mine).forEach((id) => {
    if (id.indexOf(pre) !== 0) return;
    const k = id.slice(pre.length), x = mine[id] || {}, what = DEC_LABEL[x.d] || ELIG_LABEL[x.el] || x.d;
    const idM = (r) => !!(x.ids && x.ids.some((t) => r.tagKeys.includes(t))), dtM = (r) => !!(x.dt || x.d2) && datesOf(r).some((d) => d === x.dt || d === x.d2);
    const amM = (r) => x.amt != null && Math.abs(amtOf(r) - x.amt) < 0.01, fp = !!(x.ids && x.ids.length) || !!x.dt || !!x.d2 || x.amt != null;
    let c = by.get(k);
    // a key no line has now (a twin's date put right in Tally): the one bill of the decision's documents, of the same
    // number and supplier
    if (!c && x.ids && x.ids.length) { const m = Array.from(new Set(x.ids.flatMap((t) => byDoc.get(t) || []))).filter((r) => k.indexOf(r.oldKey || r.key) === 0); if (m.length === 1) { c = m; (m[0].xk = m[0].xk || []).push(k); } }
    if (!c) return;
    // one bill with the key: its decision, unless the bill is plainly another (its documents, date and amount all differ:
    // a bill deleted in Tally and a new one of the same number)
    if (c.length === 1) {
      if (!fp || idM(c[0]) || dtM(c[0]) || amM(c[0])) { out.set(id, c[0]); return; }
      out.set(id, null);
      if (x.d || x.el) flag(c, x, "this decision (" + what + ") was made for " + (c[0].no || c[0].bookNo || "") + " (" + [inr(x.amt || 0), dmy(x.dt || x.d2)].join(", ") + "), not for this bill " + billW(c[0]) + " — choose");
      return;
    }
    // bills that share the key: the one its documents point to, then its date (books or 2B), then its amount
    const one = (f) => { const m = c.filter(f); return m.length === 1 ? m[0] : null; };
    const w = (x.ids && x.ids.length ? one(idM) : null) || (x.dt || x.d2 ? one(dtM) : null) || (x.amt != null ? one(amM) : null);
    out.set(id, w);
    if (!w && (x.d || x.el)) { const ws = c.map(billW); flag(c, x, "this decision (" + what + ") could belong to " + ws.slice(0, -1).join(", ") + " or " + ws[ws.length - 1] + " — choose"); }
  });
  return out;
}
// what the filed marks are (a change to any mark, kept 3B, 3B fetched from the portal or record in Returns filed works
// the lines out again): their own words, not their sizes
const filedSig = (b, reg) => {
  const g = (b.gstFiled || {})[reg || ""] || {};
  return JSON.stringify([Object.entries(b.portalFiled || {}).filter(([k]) => k.indexOf((reg || "") + "|") === 0),
    Object.keys(g).sort().map((m) => { const r = g[m] || {}; return [m, r.r1, r.r3b, r.r3bArn, r.r3bVia, r.snapAt, r.iff]; }),
    Object.entries(b.filed3b || {}).map(([k, v]) => [k, (v || {}).fetchedAt]),
    typeof GSTV === "object" && GSTV.list ? GSTV.list().filter((x) => x.reg === reg).map((x) => [x.id, x.form, x.per, x.arn, x.sort]) : 0]);
};

// ---------- the model, worked out once for what it depends on
let memo = null;
function model(reg) {
  const b = S.books || {};
  if (!b.vouchers && !b.twoBs) return null;
  const res = GST2B.run(reg), key = [reg, ITCDec.sig(b), Object.keys(b.twoBs || {}).join(","), filedSig(b, reg)].join("|");
  if (memo && memo.key === key && memo.res === res && memo.v === b.vouchers) return memo.m;
  const m = build(reg);
  const own = owners(reg, m.rows);
  m.rows.forEach((r) => {
    r.s = ITCDec.get(reg, [r.key].concat(r.alt, r.xk || []), r.tagKeys, (k) => own.get((reg || "") + "|" + k) === r); r.e = credit(r, r.s); r.open = isOpen(r, r.e);
    if (r.amb && r.s && r.s.src === "you" && r.s.t > r.amb.t) delete r.amb;
    // a decision kept that is no choice for the line now (a blocked 17(5) bill, a credit note, 2B's "not available"):
    // FinCom's proposal stands, and the line says so (nota)
    if (r.s && r.s.d && !r.fixed && !(r.allow || []).includes(r.s.d)) r.nota = (r.s.src === "you" ? "your " : "the old remark's ") + DEC_LABEL[r.s.d] + " doesn't apply: " + (r.blk ? "blocked credit (17(5)); FinCom keeps it blocked" : r.cn ? "a credit note reduces the credit in the month it is taken" : r.na ? "2B says this credit is not available (4(D)(2))" : "not a choice for this line; FinCom's proposal is used");
  });
  m.byTag = new Map(); m.rows.forEach((r) => r.tagKeys.forEach((k) => m.byTag.set(k, r)));
  memo = { key, res, v: b.vouchers, m };
  return m;
}

// the chip of a line in month M
function chipOf(r, M) {
  if (r.kind === "rej" || r.ims === "R" || r.ims === "P") return "ims";
  const inB = r.bm === M || !!(r.booksBy || {})[M];
  if (r.kind === "pair") {
    if (inB && r.tm <= M) return r.status === "diff" ? "diff" : "matched";
    if (inB) return "books";
    if (r.tm === M) return r.bm && r.bm < M ? "cf" : "2b";
    return "cf";
  }
  if (r.kind === "books") return r.bm === M ? "books" : "cf";
  if (r.kind === "2b") return r.tm === M ? "2b" : "cf";
  return "cf";
}

// ---------- the month: its lines and what they do to 4(A)(5)
function month(reg, M) {
  const m = model(reg);
  const cats = { held: [], excess: [], released: [], from2b: [], cn2b: [], rejBack: [] };
  const out = { rows: [], cats, effect: z(), rev: z(), revList: [] };
  if (!m) return out;
  m.rows.forEach((r) => {
    const e = r.e, inM = r.bm === M || r.tm === M || !!(r.booksBy || {})[M] || e.C === M;
    if (!inM && !(r.open && r.home && r.home < M)) return;
    const ef = r.fixed ? z() : effect(r, e, M), bk = (r.booksBy || {})[M], tk = e.C === M ? e.amt : null;
    const re = r.fixed ? z() : revEffect(r, e, M);
    const v = Object.assign({}, r, { chip: chipOf(r, M), show: shown(r, e, M), eff: ef, rev: re, el: e.el || "" });
    out.rows.push(v);
    if (nz(re)) { add(out.rev, re); out.revList.push({ r: v, amt: re }); }
    if (r.fixed || !nz(ef) && !(bk && tk)) return;
    add(out.effect, ef);
    const put = (k, amt) => { if (nz(amt)) cats[k].push({ r: v, amt }); };
    if (r.kind === "rej") { if (tot(bk || tk || z()) >= 0) (tot(ef) < 0 ? put("held", heads(ef, -1)) : put("released", ef)); else put("rejBack", ef); }
    else if (r.kind === "2b") { if (tk) (r.cn ? put("cn2b", heads(tk, -1)) : put("from2b", tk)); }
    else if (bk && !tk) put("held", bk);
    else if (bk && tk) { const d = sub(bk, tk); if (tot(d) > 0) put("excess", d); else put("released", heads(d, -1)); }
    else if (tk) put("released", tk);
  });
  return out;
}
const sumCat = (list) => { const o = Object.assign(z(), { n: list.length, list: list.map((x) => Object.assign({}, x.r, { amt: x.amt })) }); list.forEach((x) => add(o, x.amt)); return o; };

// ---------- adjustments
const ADJ = () => ((S.books || {}).itcAdj) || {};
export const Adj = {
  list(reg, ym) { const A = ADJ(); return Object.keys(A).filter((k) => A[k] && !A[k].deleted && A[k].reg === (reg || "") && A[k].ym === ym).map((k) => Object.assign({ id: k }, A[k])).sort((a, c) => String(a.at).localeCompare(String(c.at))); },
  removed(reg, ym) { const A = ADJ(); return Object.keys(A).filter((k) => A[k] && A[k].deleted && A[k].reg === (reg || "") && A[k].ym === ym).map((k) => Object.assign({ id: k }, A[k])); },
  problem(x) {
    if (!LINE_LABEL[x.line]) return "Choose the 3B line.";
    if (!H.includes(x.head)) return "Choose IGST, CGST, SGST or cess.";
    if (!/^-?\d+(\.\d+)?$/.test(String(x.amt).replace(/,/g, "").trim()) || Math.abs(N(String(x.amt).replace(/,/g, ""))) < 0.005) return "Give the amount: more than nil, a minus to reduce.";
    if (!String(x.reason || "").trim()) return "Say why (the reason is kept with the adjustment).";
    return "";
  },
  // add (no id) or change one: {ok, why, id}
  save(reg, ym, x, id) {
    const why = this.problem(x); if (why) return { ok: false, why };
    const b = S.books, at = new Date().toISOString(), by = who();
    b.itcAdj = Object.assign({}, b.itcAdj || {});
    const k = id || "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), was = b.itcAdj[k];
    b.itcAdj[k] = { reg: reg || "", ym, line: x.line, head: x.head, amt: R(N(String(x.amt).replace(/,/g, ""))), reason: String(x.reason).trim(), by: was ? was.by : by, at: was ? was.at : at,
      log: (was ? was.log || [] : []).concat([{ act: was ? "edit" : "add", by, at }]) };
    saveBooks();
    return { ok: true, id: k };
  },
  remove(id, reason) {
    const b = S.books, x = (b.itcAdj || {})[id];
    if (!x) return { ok: false, why: "No such adjustment." };
    if (!String(reason || "").trim()) return { ok: false, why: "Say why it is taken out." };
    b.itcAdj = Object.assign({}, b.itcAdj, { [id]: Object.assign({}, x, { deleted: { by: who(), at: new Date().toISOString(), reason: String(reason).trim() } }) });
    saveBooks();
    return { ok: true };
  },
  // by 3B line, each head
  sum(reg, ym) { const o = {}; LINES.forEach(([k]) => { o[k] = z(); }); this.list(reg, ym).forEach((a) => { o[a.line][a.head] = R(o[a.line][a.head] + N(a.amt)); }); return o; },
};

// next-gst-isd: an ISD's document or 2B row, as GSTR.threeBm tells them (GSTR.isdTest: a document of an entry GSTR.isISD
// says is an ISD's; a 2B row only when the books say its supplier is an ISD, review of aba40df57 B1), and a line of the
// reconciliation that is one (its documents; a line only in 2B: its row). isdRow(r, t): t, one isdTest for many lines
let vMemo = null;
const vOf = (id) => { const v = (S.books || {}).vouchers || []; if (!vMemo || vMemo.v !== v) vMemo = { v, m: new Map(v.map((x) => [x.id, x])) }; return vMemo.m.get(id); };
const isdTest = () => (typeof GSTR === "object" && GSTR.isdTest ? GSTR.isdTest(vOf) : () => false);
export const isdDoc = (x, t) => !!x && (t || isdTest())(x);
export const isdRow = (r, t) => { if (!r) return false; const f = t || isdTest(); return (r.docs && r.docs.length) ? r.docs.some((d) => f(d)) : !!(r.p && f(r.p)); };

// ---------- the wrap of GSTR.threeBm: 4(A)(5) from the decisions, the adjustments on every line, payment again
function apply0(t, ym, reg) {
  if (!t || t.quarter) return t;
  const A = Adj.sum(reg, ym), anyAdj = LINES.some(([k]) => nz(A[k]));
  const hasDec = Object.keys(((S.books || {}).itcDec) || {}).some((k) => k.startsWith((reg || "") + "|"));
  const has2b = typeof GST2B === "object" && reg && GST2B.all2b(reg).length > 0;
  // the books' input tax of the month (what GSTR.threeBm started from), before anything for 2B
  // next-gst-isd (review of e9ebac1c7, M4): an ISD's documents are 4(A)(4)'s, held back or taken as GSTR.threeBm does for
  // 4(A)(5): base (4(A)(5)'s) and baseI (4(A)(4)'s) are the books' credit of each before 2B
  // (review of aba40df57, B1: what GSTR.threeBm moved to 4(A)(4) is its isdAdj, after it kept 4(A)(4) from going below nothing)
  const g = (o) => o || z(), base = z(), dI0 = g(t.isdAdj), baseI = z();
  H.forEach((k) => { base[k] = R(N(t.other[k]) + N(g(t.held)[k]) - N(g(t.released)[k]) + N(g(t.cn2b)[k]) - N(g(t.rejBack)[k]) + N(dI0[k]) - N(g(t.reclaim)[k]));
    baseI[k] = R(N(g(t.isd)[k]) - N(dI0[k])); });
  if (!anyAdj && !hasDec && !has2b) return Object.assign(t, { itcBase: base, itcBaseIsd: baseI, itcAdj: A });
  const mo = has2b || hasDec ? month(reg, ym) : { cats: { held: [], excess: [], released: [], from2b: [], cn2b: [], rejBack: [] }, effect: z(), rows: [], rev: z(), revList: [] };
  const c0 = mo.cats, sp = (i) => { const o = {}; Object.keys(c0).forEach((k) => { o[k] = c0[k].filter((x) => isdRow(x.r, iT) === i); }); return o; }, iT = isdTest(), c = sp(false), cI = sp(true);
  const held = Object.assign(sumCat(c0.held.concat(c0.excess)), { na: R(c0.held.filter((x) => x.r.na).reduce((s, x) => s + tot(x.amt), 0)) }), released = sumCat(c0.released.concat(c0.from2b)), cn2b = sumCat(c0.cn2b), rejBack = sumCat(c0.rejBack);
  const hI = sumCat(cI.held.concat(cI.excess)), rI = sumCat(cI.released.concat(cI.from2b)), nI = sumCat(cI.cn2b), bI = sumCat(cI.rejBack);
  const other = Object.assign({}, t.other), isd = Object.assign({}, g(t.isd)), isdAdj = z();
  // (as GSTR.threeBm: 2B's decisions never take 4(A)(4) below nothing; the rest stays in 4(A)(5))
  H.forEach((k) => { let dI = R(rI[k] - hI[k] - nI[k] + bI[k]); if (dI < 0) dI = R(Math.max(dI, -Math.max(0, baseI[k]))); isdAdj[k] = dI;
    other[k] = R(base[k] - held[k] + released[k] - cn2b[k] + rejBack[k] - dI + N(g(t.reclaim)[k]) + A["4A5"][k]);
    isd[k] = R(baseI[k] + dI + A["4A4"][k]); });
  const plus = (o, a) => { const x = Object.assign({}, o || {}); H.forEach((k) => { x[k] = R(N(x[k]) + a[k]); }); return x; };
  const impGoods = plus(t.impGoods, A["4A1"]), impServ = plus(t.impServ, A["4A2"]), rcmIn = plus(t.rcmIn, A["4A3"]);
  const itc = {}; H.forEach((k) => { itc[k] = R(N(impGoods[k]) + N(impServ[k]) + N(rcmIn[k]) + N(isd[k]) + N(other[k])); });
  const rev1 = plus(plus(t.rev1, A["4B1"]), mo.rev), rev2 = plus(t.rev2, A["4B2"]), na = plus(t.na, A["4D2"]);
  const netItc = {}; H.forEach((k) => { netItc[k] = R(itc[k] - N(rev1[k]) - N(rev2[k])); });
  // (with 3.1(b)'s IGST and cess, as GSTR.threeBm: the owner, 23-Nov-2026)
  // (and the value carried of a negative 3.1(b), (c), (e), with 3.1(b)'s own tax: GSTR.pay31; review of ad4be74c3)
  const pay = GSTR.pay31 ? GSTR.pay31(t, netItc) : GSTR.setOff(t.net, t.rcmOut, netItc, t.opening, t.zero);
  // next-fix-toggles (the owner: "ineligible ITC to eligible ITC, it did not convert"): the 17(5) reversal is the person's
  // choice too where they set one, so the register's tie-out, GSTR-9 7E and the 3B workbook (they read t.reversal) agree
  const reversal = plus(t.reversal, mo.rev);
  return Object.assign(t, { other, isd, isdAdj: H.some((k) => Math.abs(isdAdj[k]) >= 0.005) ? isdAdj : undefined, itcBaseIsd: baseI, impGoods, impServ, rcmIn, itc, rev1, rev2, na, netItc, pay, payable: pay.cash, held, released, cn2b, rejBack, itcBase: base, itcAdj: A, reversal,
    itcRev: sumCat(mo.revList), itcCats: { held: sumCat(c.held), excess: sumCat(c.excess), released: sumCat(c.released), from2b: sumCat(c.from2b), cn2b: sumCat(c.cn2b), rejBack: sumCat(c.rejBack) },
    itcCatsIsd: { held: sumCat(cI.held), excess: sumCat(cI.excess), released: sumCat(cI.released), from2b: sumCat(cI.from2b), cn2b: nI, rejBack: bI } });
}
// ---------- a filed period's table 4 is the figures filed (reviews three to five of the Final ITC work: the figures, never
// the lines' decisions). A period is filed by its marks other than a fetched 3B (markOf: a typed date or ARN, a return
// filed or kept through the app, the portal's return status list): a fetched 3B never proves itself. Its figures, the
// first there is:
//   1. the GSTR-3B FinCom keeps as filed (filed or kept through the app: GSTF's snap)
//   2. the GSTR-3B fetched from the portal (b.filed3b, the GST API's RETSUM, which says nothing of saved or filed): used
//      only when it was fetched after the filing day (India time; the portal's status list gives no time of day), has
//      table 4(A)'s rows (itc_elg.itc_avl), is this registration's and period's, and of July 2022 on (before notification
//      14/2022, itc_inelg "RUL" was section 17(5), not 4(D)(1)); else set aside, and why said ("fetch it again")
//   3. table 4 as FinCom first saw the period filed (a freeze; not the return itself): one item a computer, registration
//      and period (books.reco2b["t4|<reg>|<YYYYMM>|<computer>"]: no computer's save takes another's), with the mark it was
//      taken under (mk: filing date and ARN) and the period's kind (p: m monthly, q a QRMP quarter). Kept while the period
//      is filed by any mark (a date or ARN put right, a second mark: never taken again). The mark taken off: set aside
//      (off), put back when the period is marked filed again with the same date and ARN; marked with another date or ARN:
//      neither used until a person chooses (the figures held before, or today's). Two computers' figures that differ (one
//      set aside, too): neither used until a person chooses. A person's choice (Freeze.use, Freeze.again, Freeze.undo) is
//      asked first, recorded in the audit trail, and keeps what it replaced, set aside, to be undone
// A quarterly (QRMP) return: the quarter's figures replace the quarter's (GSTQ.threeBQ: its 3B, JSON, payment and the
// credit it carries to the next quarter); its months stay as worked out, labelled (itcQ). The period's kind changed since
// a freeze was taken (QRMP <-> monthly): not used, and said.
// Figures worked out now that differ: kept beside (itcNow), with the difference (itcFiled.diff): "changed after <period>
// was filed — goes in the next return", and the lines that made it (ITCF.filedChecks)
const T4K = ["impGoods", "impServ", "rcmIn", "isd", "other", "rev1", "rev2", "reclaim", "na"];
export const T4L = { impGoods: "4A1", impServ: "4A2", rcmIn: "4A3", isd: "4A4", other: "4A5", rev1: "4B1", rev2: "4B2", reclaim: "4D1", na: "4D2" };
const pick = (t) => { const o = {}; T4K.forEach((k) => { o[k] = heads((t || {})[k] || z()); }); return o; };
let devId = "";
const dev = () => devId || (devId = (() => { try { let d = localStorage.getItem("fincom-itc-dev"); if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem("fincom-itc-dev", d); } return d; } catch (e) { return "here"; } })());
// kept at once, with the client it is of (never another client's, opened meanwhile)
const keep = () => { const b = S.books, cid = b && b.cid; if (!b) return; Promise.resolve().then(() => { try { if (S.books === b) saveBooks(); else if (typeof Books === "object" && Books.save && cid) Books.save(cid, b); } catch (e) { /* the next save */ } }); };
const isoDay = (d) => { const s = String(d || ""), m = s.match(/^(\d{2})-(\d{2})-(\d{4})/); return m ? m[3] + "-" + m[2] + "-" + m[1] : s.slice(0, 10); };
const istDay = (iso) => { const t = Date.parse(iso || ""); return isNaN(t) ? "" : new Date(t + 19800000).toISOString().slice(0, 10); };
const dmyI = (d) => { const x = isoDay(d); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x.slice(8, 10) + "-" + x.slice(5, 7) + "-" + x.slice(0, 4) : x; };
const quarterOf = (reg, ym) => typeof GSTSet === "object" && GSTSet.typeOf && GSTSet.typeOf(ym, reg) === "qrmp";
const kindOf = (reg, ym) => (quarterOf(reg, ym) ? "q" : "m");
// a quarter in words: "Apr–Jun 2026" (its months, the year of its last)
// the months of the quarter ending qEnd (yyyymm), from its first
const qMonths = (qEnd) => { const s = typeof GSTSet === "object" && GSTSet.qStart ? GSTSet.qStart(qEnd) : qEnd, out = []; let y = +s.slice(0, 4), m = +s.slice(4, 6);
  for (let i = 0; i < 3; i++) { const k = String(y) + String(m).padStart(2, "0"); out.push(k); if (k >= qEnd) break; m++; if (m > 12) { m = 1; y++; } } return out; };
export const qW = (qEnd) => { const s = typeof GSTSet === "object" && GSTSet.qStart ? GSTSet.qStart(qEnd) : qEnd, n = (m) => String(lab(m)).slice(0, 3); return n(s) + "–" + n(qEnd) + " " + qEnd.slice(0, 4); };
const perW = (reg, ym, p) => ((p || kindOf(reg, ym)) === "q" ? qW(ym) : lab(ym));
// the period's filed mark, the fetched 3B left out (it never proves itself)
// Its filing day (on): the portal's return status list's when it has one, else the latest of the dates typed and of the
// return's PDF (the sixth review: a date typed earlier never beats a later one); typedOnly: the date only typed, an ARN
// beside it or not (the seventh review): no status list, no PDF, not filed or kept through the app - too little to take a
// fetched 3B as the one filed
const filed0 = (reg, ym) => { const f = GSTLock.filed; return f.orig ? f.orig.call(GSTLock, reg, ym, "r3b") : f.call(GSTLock, reg, ym, "r3b"); };
export function markOf(reg, ym) {
  const b = S.books; if (!b || typeof GSTLock !== "object" || !GSTLock.filed) return null;
  const f3 = b.filed3b; let fm;
  if (!f3 || !Object.keys(f3).length) fm = filed0(reg, ym); else { b.filed3b = {}; try { fm = filed0(reg, ym); } finally { b.filed3b = f3; } }
  if (!fm) return null;
  const per = fm.per || ym, r = (typeof GSTF === "object" && GSTF.peek ? GSTF.peek(per, reg) : null) || {}, p = (b.portalFiled || {})[reg + "|r3b|" + per] || null;
  const v = typeof GSTV === "object" && GSTV.copies ? (GSTV.copies(reg, "r3b", per) || [])[0] : null;
  const list = p && p.dof ? isoDay(p.dof) : "", dates = [r.r3b, v && v.arnDate].map(isoDay).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
  const on = list || dates.pop() || (/^\d{4}-\d{2}-\d{2}/.test(String(fm.on || "")) && !r.r3b && !(v && v.arnDate) ? isoDay(fm.on) : "");
  const arn = fm.arn || (p && p.arn) || r.r3bArn || (v && v.arn) || "";
  return Object.assign({}, fm, { on, arn, typedOnly: !p && !v && r.r3bVia !== "api" && !r.snap });
}
const todayI = () => istDay(new Date().toISOString());
const mkOf = (fm) => (fm ? isoDay(fm.on) + "|" + (fm.arn || "") : "");
// may this person choose a period's figures as filed: as marking a period filed (an owner or staff; working alone: yes)
export const canChoose = () => { const r = (S.account && S.account.me && S.account.me.role) || ""; return !S.account || !r || r === "owner" || r === "staff"; };
const FZ = (reg, ym) => "t4|" + (reg || "") + "|" + ym + "|";
// the audit trail keeps a line of words (auditEvent: String(detail), 500 characters): the choice in one line, as
// "reg 09 · Apr-2026 · use (computer K7R, 12-06 10:30) · 4A5 8,280→4,680 · 4B1 360→360 · net 7,920→4,320"
const n0 = (v) => (typeof INR === "object" ? INR.format(R(v)) : String(R(v)));
const t4W = (a, c) => { if (!a) return "4A5 " + n0(tot((c || {}).other)) + " · 4B1 " + n0(tot((c || {}).rev1)) + " (none held before)"; const tA = (x) => ["impGoods", "impServ", "rcmIn", "isd", "other"].reduce((s0, k) => s0 + tot((x || {})[k]), 0), nt = (x) => tA(x) - tot((x || {}).rev1) - tot((x || {}).rev2);
  return "4A5 " + n0(tot((a || {}).other)) + "→" + n0(tot((c || {}).other)) + " · 4B1 " + n0(tot((a || {}).rev1)) + "→" + n0(tot((c || {}).rev1)) + " · net " + n0(nt(a)) + "→" + n0(nt(c)); };
const audit = (what, d) => { try { if (typeof auditEvent === "function") auditEvent(what, ("reg " + d.reg + " · " + perW(d.reg, d.ym) + " · " + d.choice + " · " + t4W(d.before, d.after) + " · by " + (who() || "this computer")).slice(0, 490), S.coId); } catch (e) { /* the trail is best kept, never in the way */ } };
// (the sixth review) the GST events that gave the trail an object ("[object Object]"): in words, the same way
if (typeof auditEvent === "function" && !auditEvent.itc) {
  const ae0 = auditEvent, word = (v) => (v == null ? "" : Array.isArray(v) ? v.map(word).join(", ") : typeof v === "object" ? Object.keys(v).filter((k) => v[k] != null && v[k] !== "").map((k) => k + " " + word(v[k])).join(", ") : String(v));
  const f = function (what, detail, cid) { if (/^gst_/.test(String(what)) && detail && typeof detail === "object") detail = Object.keys(detail).filter((k) => detail[k] != null && detail[k] !== "").map((k) => k + " " + word(detail[k])).join(" · ").slice(0, 490); return ae0.call(this, what, detail, cid); };
  f.itc = 1; globalThis.auditEvent = f;
}
export const Freeze = {
  all(reg, ym) { const st = (S.books || {}).reco2b || {}, p = FZ(reg, ym); return Object.keys(st).filter((k) => k.indexOf(p) === 0 && st[k]).map((k) => Object.assign({ key: k, pc: k.slice(p.length) }, st[k])).sort((a, c) => String(a.at).localeCompare(String(c.at))); },
  items(reg, ym) { return this.all(reg, ym).filter((x) => !x.off); },
  // (put while a period is worked out, inside the carried credit's own working: GSTR._carry is not let go here)
  put(k, v) { const st = GST2B.state(), x = Object.assign({}, v); delete x.key; delete x.pc; st[k] = x; keep(); },
  set(reg, ym, L, mk, p, key) { this.put(key || FZ(reg, ym) + dev(), { at: new Date().toISOString(), by: who(), mk: mk || "", p: p || kindOf(reg, ym), t4: pick(L) }); },
  // the mark taken off: set aside, with when; marked filed again with the same date and ARN: put back
  archive(reg, ym) { const a = this.items(reg, ym); if (!a.length) return 0; const at = new Date().toISOString(); a.forEach((x) => this.put(x.key, Object.assign({}, x, { off: at, offWhy: "unmarked" }))); return a.length; },
  restore(reg, ym, mk) { if (this.items(reg, ym).length) return 0; const a = this.all(reg, ym).filter((x) => x.off && x.offWhy === "unmarked" && x.mk === mk); a.forEach((x) => { const v = Object.assign({}, x); delete v.off; delete v.offWhy; this.put(x.key, v); }); return a.length; },
  // a person's choice, asked first (the screen): one set of figures (key) or today's (again) as the period's as filed; what
  // it replaces set aside (offWhy: replaced, cid: the choice), so undo puts it back. ok: false and why, when not allowed
  choose(reg, ym, key, how) {
    if (!canChoose()) return { ok: false, why: "Only the owner or staff can choose a period's figures as filed." };
    const all = this.all(reg, ym), was = all.find((x) => !x.off), fm = markOf(reg, ym), mk = mkOf(fm), cid = Math.random().toString(36).slice(2, 9), at = new Date().toISOString();
    const now = rawNow(reg, ym), pickd = key ? all.find((x) => x.key === key) : null;
    if (key && !pickd) return { ok: false, why: "Those figures are no longer here." };
    // each entry it replaces, and the one it uses, keep what they were (prev), for undo to put back exactly
    all.filter((x) => x.key !== key && (!x.off || x.offWhy === "unmarked")).forEach((x) => this.put(x.key, Object.assign({}, x, { off: at, offWhy: "replaced", cid, prev: { off: x.off || "", offWhy: x.offWhy || "" } })));
    if (pickd) this.put(pickd.key, Object.assign({}, pickd, { off: undefined, offWhy: undefined, mk, prev: { off: pickd.off || "", offWhy: pickd.offWhy || "", mk: pickd.mk || "" }, chose: { cid, by: who(), at, how: "use" } }));
    else this.put(FZ(reg, ym) + dev() + "-" + cid, { at, by: who(), mk, p: kindOf(reg, ym), t4: pick(now), chose: { cid, by: who(), at, how: "again" } });
    audit("gst_filed_figures_chosen", { reg, ym, choice: key ? "use (" + (pickd.by ? pickd.by + ", " : "") + "computer " + pickd.pc + ", " + dmyI(pickd.at).slice(0, 5) + " " + String(pickd.at).slice(11, 16) + ")" : "hold today's figures", before: (was || all.filter((x) => x.offWhy === "unmarked").sort((x, y) => String(y.at).localeCompare(String(x.at)))[0] || {}).t4 || null, after: key ? pickd.t4 : pick(now) });
    GSTR._carry = null;
    return { ok: true };
  },
  use(reg, ym, key) { return this.choose(reg, ym, key); },
  again(reg, ym) { return this.choose(reg, ym, ""); },
  // the last choice undone: what it replaced back, what it put set aside
  undo(reg, ym) {
    if (!canChoose()) return { ok: false, why: "Only the owner or staff can choose a period's figures as filed." };
    const all = this.all(reg, ym), cur = all.find((x) => !x.off && x.chose); if (!cur) return { ok: false, why: "Nothing chosen to undo." };
    const cid = cur.chose.cid, at = new Date().toISOString(), back = (x, v) => { delete v.prev; if (x.prev && x.prev.off) { v.off = x.prev.off; v.offWhy = x.prev.offWhy; } else { delete v.off; delete v.offWhy; } return v; };
    // the figures the choice used: as they were before it (one set aside stays set aside); today's held: set aside
    if (cur.chose.how === "use" && cur.prev) { const v = back(cur, Object.assign({}, cur)); delete v.chose; if (cur.prev.mk != null) v.mk = cur.prev.mk; this.put(cur.key, v); }
    else this.put(cur.key, Object.assign({}, cur, { off: at, offWhy: "undone" }));
    all.filter((x) => x.cid === cid && x.offWhy === "replaced").forEach((x) => { const v = back(x, Object.assign({}, x)); delete v.cid; this.put(x.key, v); });
    audit("gst_filed_figures_chosen", { reg, ym, choice: "undo", before: cur.t4, after: (all.find((x) => x.cid === cid) || {}).t4 || null });
    GSTR._carry = null;
    return { ok: true };
  },
};
const fromJson = (e) => { const o = pick({}), h = (x) => ({ igst: N(x.iamt), cgst: N(x.camt), sgst: N(x.samt), cess: N(x.csamt) });
  const put = (k, x) => { if (k && x) o[k] = add(o[k], h(x)); };
  (e.itc_avl || []).forEach((x) => put({ IMPG: "impGoods", IMPS: "impServ", ISRC: "rcmIn", ISD: "isd", OTH: "other" }[x.ty], x));
  (e.itc_rev || []).forEach((x) => put(x.ty === "RUL" ? "rev1" : "rev2", x));
  (e.itc_inelg || []).forEach((x) => put(x.ty === "RUL" ? "reclaim" : "na", x));
  return o; };
const sameT4 = (a, c) => T4K.every((k) => !nz(sub((a || {})[k], (c || {})[k])));
// the portal's 3B for the period, or why it is not used (fm: the period's mark without it)
function portal(reg, ym, fm) {
  const g = (GSTR.gstins(S.books) || []).find((x) => x.slice(0, 2) === reg) || "", f = ((S.books || {}).filed3b || {})[g + "|" + ym];
  if (!f || !fm) return null;
  const j = f.json || {}, e = j.itc_elg || {}, rp = ym.slice(4, 6) + ym.slice(0, 4), on = isoDay(fm.on), got = istDay(f.fetchedAt);
  if (!on) return { why: "the filing date isn't known — type the date the return was filed", needDate: 1 };
  if (fm.typedOnly) return { why: "the 3B FinCom fetched on " + dmyI(got) + " is not taken as the one filed: the filing date is only typed (" + dmyI(on) + ") — bring in the portal's list of returns filed, or the return's PDF, to use it" };
  if (got === on) return todayI() > on ? { why: "the 3B FinCom fetched on " + dmyI(got) + " was fetched on the filing day, so it may be the saved return — fetch it again", fetch: 1 }
    : { why: "the 3B FinCom fetched on " + dmyI(got) + " was fetched on the filing day — FinCom fetches it again tomorrow", fetch: 0 };
  if (!(got && got > on)) return { why: "the 3B FinCom fetched on " + dmyI(got || f.fetchedAt) + " was fetched before the return was filed (" + dmyI(on) + ") — fetch it again", fetch: 1 };
  const why = (f.gstin && f.gstin !== g) || (j.gstin && j.gstin !== g) || (j.ret_period && j.ret_period !== rp) || (f.ym && f.ym !== ym) ? "it is of another registration or period"
    : !(Array.isArray(e.itc_avl) && e.itc_avl.length) ? "it has no table 4(A) rows"
    : ym < "202207" ? "it is of a period before July 2022, when its table 4(D) was read differently" : "";
  return why ? { why: "The GSTR-3B fetched from the portal for " + lab(ym) + " is not used: " + why + "." } : { src: "the GSTR-3B fetched from the portal", at: f.fetchedAt || "", L: fromJson(e) };
}
const cand = (y) => ({ key: y.key, pc: y.pc, by: y.by || "", at: y.at, mk: y.mk || "", off: !!y.off, L: pick(y.t4) });
export function filedFigs(reg, ym, fm) {
  fm = fm === undefined ? markOf(reg, ym) : fm;
  const r = typeof GSTF === "object" && GSTF.peek ? GSTF.peek(ym, reg) : null;
  if (r && r.snap) return { src: "the GSTR-3B kept as filed", at: r.snapAt || "", L: pick(r.snap) };
  const pt = portal(reg, ym, fm);
  if (pt && pt.L) return pt;
  const note = pt ? pt.why : "", fetch = !!(pt && pt.fetch), needDate = !!(pt && pt.needDate), k = kindOf(reg, ym), all = Freeze.all(reg, ym);
  const src = "table 4 as FinCom first saw " + perW(reg, ym) + " filed — not the return itself";
  // a freeze of the other kind of period (the client's QRMP setting changed since): not used, and said
  const other = all.filter((y) => !y.off && y.p && y.p !== k);
  if (other.length) return { none: 1, hold: 1, fetch, note: (note ? note + ". " : "") + (other[0].p === "q" ? "This quarter was filed as QRMP; the client is now set to monthly" : "This month was filed as a monthly return; the client is now set to QRMP") + " — check the setting" };
  const on = all.filter((y) => !y.off), aside = all.filter((y) => y.off && y.offWhy === "unmarked" && (!y.p || y.p === k));
  if (!on.length && !aside.length) return note ? { none: 1, note, fetch, needDate } : null;
  // the period marked filed again with another date or ARN: the figures held before, to choose
  if (!on.length) return { src, earlier: 1, fetch, note, needDate, choose: aside.map(cand) };
  const diff = on.concat(aside).some((y) => !sameT4(y.t4, on[0].t4));
  if (diff) return { src, fetch, note, needDate, choose: on.concat(aside.filter((y) => !sameT4(y.t4, on[0].t4))).map(cand) };
  return { src, at: on[0].at, L: pick(on[0].t4), first: 1, fetch, note, needDate, chose: on[0].chose || null };
}
let rawN = 0;
// the period's table 4 as worked out from the books (a quarter: its three months)
function rawNow(reg, ym) { rawN++; GSTR._carry = null; try { return pick(quarterOf(reg, ym) && typeof GSTQ === "object" ? GSTQ.threeBQ(ym, reg) : GSTR.threeBm(ym, reg)); } finally { rawN--; GSTR._carry = null; } }
// the figures as filed put on t (a month's 3B, or a quarter's: GSTQ.threeBQ), the worked-out ones beside
function fixPeriod(t, per, reg) {
  const fm = markOf(reg, per);
  if (!fm) { Freeze.archive(reg, per); return t; }
  // a filing date in the future (typed wrongly): no figures held from it; said, to correct
  if (fm.on && fm.on > todayI()) return Object.assign(t, { itcFiled: { ym: per, q: !!t.quarter, diff: {}, note: "the filing date " + dmyI(fm.on) + " is in the future — correct it", needDate: 1 } });
  const mk = mkOf(fm); Freeze.restore(reg, per, mk);
  const now = pick(t), F = filedFigs(reg, per, fm);
  if (!F || (F.none && !F.hold)) { Freeze.set(reg, per, now, mk); return F && F.note ? Object.assign(t, { itcFiled: { ym: per, q: !!t.quarter, diff: {}, note: F.note, fetch: F.fetch, needDate: F.needDate } }) : t; }
  const info = { ym: per, q: !!t.quarter, src: F.src || "", at: F.at || "", first: !!F.first, note: F.note || "", fetch: !!F.fetch, needDate: !!F.needDate, chose: F.chose || null, diff: {} };
  if (F.none) return Object.assign(t, { itcFiled: info });
  const dOf = (L) => { const d = {}; T4K.forEach((k) => { const x = sub(now[k], L[k]); if (nz(x)) d[T4L[k]] = x; }); return d; };
  // figures to choose from: neither used as filed until a person chooses
  if (F.choose) return Object.assign(t, { itcFiled: Object.assign(info, { earlier: !!F.earlier, choose: F.choose.map((c) => Object.assign(c, { diff: dOf(c.L) })) }) });
  info.diff = dOf(F.L);
  if (!Object.keys(info.diff).length) return info.note || info.chose ? Object.assign(t, { itcFiled: info }) : t;
  const was = now;
  T4K.forEach((k) => { t[k] = heads(F.L[k]); });
  const itc = z(), netItc = z(), dRev1 = sub(t.rev1, was.rev1);
  H.forEach((k) => { itc[k] = R(N(t.impGoods[k]) + N(t.impServ[k]) + N(t.rcmIn[k]) + N(t.isd[k]) + N(t.other[k])); netItc[k] = R(itc[k] - N(t.rev1[k]) - N(t.rev2[k])); });
  const pay = GSTR.pay31 ? GSTR.pay31(t, netItc) : GSTR.setOff(t.net, t.rcmOut, netItc, t.opening, t.zero);
  // the parts that explain the worked-out figures go beside them: no view shows the figures as filed with the parts of
  // others; 4(B)(1)'s section 17(5) part (blocked) and the 17(5) reversal move with 4(B)(1)
  const parts = {}; ["itcRev", "itcCats", "itcCatsIsd", "held", "released", "cn2b", "rejBack", "blocked", "reversal"].forEach((k) => { if (t[k] !== undefined) parts[k] = t[k]; });
  const none = { igst: 0, cgst: 0, sgst: 0, cess: 0, n: 0, list: [] }, cats = { held: none, excess: none, released: none, from2b: none, cn2b: none, rejBack: none };
  const out = { itc, netItc, pay, itcNow: now, itcNowParts: parts, itcFiled: info, itcRev: none, itcCats: cats, itcCatsIsd: cats,
    held: Object.assign({}, none, { na: 0 }), released: none, cn2b: none, rejBack: none,
    blocked: t.blocked ? add(heads(t.blocked), dRev1) : t.blocked, reversal: t.reversal ? add(heads(t.reversal), dRev1) : t.reversal };
  if (t.quarter) {
    // the quarter's cash after its PMT-06 deposits, as GSTQ.threeBQ works it
    const dep = t.pmt || z(), cashAfter = {}, pmtLeft = {};
    H.forEach((h) => { cashAfter[h] = R(Math.max(0, N(pay.cash[h]) - N(dep[h]))); pmtLeft[h] = R(Math.max(0, N(dep[h]) - N(pay.cash[h]))); });
    Object.assign(out, { cashAfter, pmtLeft, payable: R(H.reduce((a, h) => a + cashAfter[h], 0)) });
  } else out.payable = pay.cash;
  return Object.assign(t, out);
}
function filedFix(t, ym, reg) {
  if (rawN || !t || t.quarter || !reg || typeof GSTLock !== "object" || !GSTLock.filed) return t;
  // a quarterly return's months: as worked out; the quarter's figures go on the quarter (GSTQ.threeBQ, wrapped below)
  if (quarterOf(reg, ym)) { const q = GSTLock.per ? GSTLock.per(reg, ym) : ym; if (markOf(reg, q)) t.itcQ = q; return t; }
  return fixPeriod(t, ym, reg);
}
const apply = (t, ym, reg) => filedFix(apply0(t, ym, reg), ym, reg);
if (typeof GSTQ === "object" && GSTQ.threeBQ && !GSTQ.threeBQ.itcFinal) {
  const q0 = GSTQ.threeBQ;
  GSTQ.threeBQ = function (qEnd, reg) {
    const t = q0.apply(this, arguments);
    try { return rawN || !reg || typeof GSTLock !== "object" || !GSTLock.filed ? t : fixPeriod(t, qEnd, reg); } catch (e) { if (typeof console === "object") console.error("ITC final (quarter)", e); return t; }
  };
  GSTQ.threeBQ.itcFinal = true;
}
// MIS's GST payable by registration (src/js/07-mis.js MIS.byReg adds the months' 3Bs): a QRMP quarter filed counts whole,
// as filed (its months' working out, the quarter in) - here, so legacy.js is as it was
if (typeof MIS === "object" && MIS.byReg && !MIS.byReg.itc) {
  const b0 = MIS.byReg, due = (t) => R(Math.max(0, H.reduce((a, h) => a + N((t.net || {})[h]), 0) + N((t.zero || {}).igst) + N((t.zero || {}).cess) - H.reduce((a, h) => a + N((t.netItc || {})[h]), 0)));
  MIS.byReg = function () {
    const out = b0.apply(this, arguments);
    // the report's range holds the whole quarter: the quarter as filed; part of it: the months as worked out, said
    try { (out || []).forEach((x) => { let d = 0; const ms = x.months || [], notes = new Set();
      ms.forEach((mm) => { const q = ITCF.qFiled(x.reg, mm); if (!q) return; if (!qMonths(q).every((y) => ms.includes(y))) { notes.add(qW(q) + " was filed — month figures are FinCom's working"); return; }
        d -= due(GSTR.threeBm(mm, x.reg)); if (q === mm) d += due(GSTQ.threeBQ(q, x.reg)); });
      if (d) x.gstPay = R(x.gstPay + d); if (notes.size) x.qNotes = Array.from(notes); }); } catch (e) { /* as worked out */ }
    return out;
  };
  MIS.byReg.itc = 1;
}
// (the sixth review) a GSTR-3B fetched from the portal with no other mark still holds the month (the safe side), said as
// what it is: "a GSTR-3B for … was fetched from the portal — mark the month filed if it was", never "filed on …"
if (typeof GSTLock === "object" && GSTLock.filed && !GSTLock.filed.orig) {
  const f0 = GSTLock.filed, w0 = GSTLock.words;
  GSTLock.filed = function (reg, ym, form) {
    const x = f0.apply(this, arguments), b = S.books;
    if (!x || (form || "r3b") !== "r3b" || !b || !b.filed3b || !Object.keys(b.filed3b).length) return x;
    const f3 = b.filed3b; let y; b.filed3b = {}; try { y = f0.call(this, reg, ym, "r3b"); } finally { b.filed3b = f3; }
    return y ? x : Object.assign({}, x, { f3only: true });
  };
  GSTLock.filed.orig = f0;
  if (w0) GSTLock.words = function (x) { return x && x.f3only ? "A GSTR-3B for " + lab(x.per) + " was fetched from the portal — mark the month filed if it was. Changes to it are then made as an adjustment in the current month (ITC adjustments)." : w0.apply(this, arguments); };
}
// a filing date typed in the future: refused when it is typed (gstfSet, src/js/35)
if (typeof gstfSet === "function" && !gstfSet.itc) {
  const s0 = gstfSet, f = function (k, v) { if ((k === "r1" || k === "r3b") && v && isoDay(v) > todayI()) { toast("A filing date can't be in the future."); render(); return undefined; } return s0.apply(this, arguments); };
  f.itc = 1; globalThis.gstfSet = f;
}
// the filed mark taken off (the date box emptied): what FinCom holds as filed for the period is set aside (Freeze.archive,
// put back if it is marked filed again with the same date and ARN); the question says so first
if (typeof GSTMark === "object" && GSTMark.clear && !GSTMark.clear.itc) {
  const c0 = GSTMark.clear, a0 = GSTMark.ask;
  GSTMark.clear = function (ym, reg, k) { const r = c0.apply(this, arguments); if (k === "r3b") { GSTR._carry = null; const per = GSTLock.per ? GSTLock.per(reg, ym) : ym; if (!markOf(reg, per)) Freeze.archive(reg, per); } return r; };
  GSTMark.clear.itc = 1;
  if (a0) GSTMark.ask = function (ym, reg, k, go) {
    const it = k === "r3b" ? Freeze.items(reg, GSTLock.per ? GSTLock.per(reg, ym) : ym) : [];
    if (!it.length || typeof askConfirm !== "function") return a0.apply(this, arguments);
    const say = "The figures FinCom holds as filed for it (table 4 as first seen filed, " + String(it[0].at).slice(0, 10) + ") are set aside: kept, and used again if it is marked filed again with the same date and ARN. To hold today's figures as filed instead, use “Hold today's figures as filed” on Purchase › Final ITC once it is marked again.";
    const r = GSTF.peek(ym, reg), asks = r[k + "Arn"] || (k === "r3b" && r.snap);
    // its own question asked (an ARN, a kept 3B): one question, saying this too
    if (asks) { const G = globalThis, ac = G.askConfirm; G.askConfirm = (o) => ac(Object.assign({}, o, { body: (o.body || "") + " " + esc(say) })); try { return a0.apply(this, arguments); } finally { G.askConfirm = ac; } }
    const me = this, args = arguments;
    askConfirm({ title: "Take off the filed mark?", ok: "Take it off", body: esc("GSTR-3B for " + lab(ym) + " goes back to not filed. " + say) })
      .then((x) => { if (x && x.ok) a0.apply(me, args); else render(); });
  };
}
if (typeof GSTR === "object" && GSTR.threeBm && !GSTR.threeBm.itcFinal) {
  const orig = GSTR.threeBm;
  GSTR.threeBm = function (ym, reg) {
    const t = orig.call(this, ym, reg);
    try { return apply(t, ym, reg); } catch (e) { if (typeof console === "object") console.error("ITC final", e); return t; }
  };
  GSTR.threeBm.itcFinal = true;
  GSTR.threeBm.orig = orig;
}

// ---------- letters to suppliers: every line set to follow up or ask to correct
function lettersOf(reg, rows) {
  const st = typeof ITCT === "object" ? ITCT.store(reg) : { sent: {}, contact: {} }, m = {};
  rows.filter((r) => r.show.code === "follow" || r.show.code === "correct").forEach((r) => {
    const k = r.gstin || r.party || "?", s = m[k] = m[k] || { key: k, gstin: r.gstin, party: r.party, rows: [], tax: 0 };
    s.rows.push(r); s.tax = R(s.tax + Math.abs(tot(r.kind === "2b" ? r.pTax : r.kind === "pair" && r.status === "diff" ? sub(r.bTax, r.pTax) : r.bTax || r.pTax)));
  });
  return Object.values(m).map((s) => {
    const c = typeof GSTSet === "object" ? GSTSet.contact(s.gstin, s.party, st.contact[s.key]) : {}, sent = (st.sent || {})[s.key] || [];
    return Object.assign(s, { email: c.email || "", phone: c.phone || "", sent, lastSent: sent[sent.length - 1] || "", text: letter(reg, s) });
  }).sort((a, c) => c.tax - a.tax);
}
function letter(reg, s) {
  const co = (typeof CO === "function" && CO()) || {}, m = (v) => INR.format(R(v)), d = (x) => GSTAmend.dmy(x), taxOf = (o) => m(Math.abs(tot(o)));
  const g = (GSTR.gstins(S.books) || []).find((x) => x.slice(0, 2) === reg) || co.gstin || "";
  const parts = [
    ["Invoices in our books that do not appear in our GSTR-2B. Please report them in your GSTR-1 / IFF:", s.rows.filter((r) => r.kind === "books" && !r.fixed), (r) => "Invoice " + r.bookNo + " dated " + d(r.date) + ", tax " + taxOf(r.bTax)],
    ["Invoices reported with different figures. Please amend them in your GSTR-1:", s.rows.filter((r) => r.kind === "pair"), (r) => "Invoice " + (r.no || r.bookNo) + " dated " + d(r.date) + ": tax " + taxOf(r.bTax) + " in our books, " + taxOf(r.pTax) + " in your return"],
    ["Credit notes you issued to us that are not in your return:", s.rows.filter((r) => r.kind === "books" && r.fixed), (r) => "Note " + r.bookNo + " dated " + d(r.date) + ", tax " + taxOf(r.bTax)],
    ["Documents we have rejected in the Invoice Management System. Please amend or cancel them in your GSTR-1A / GSTR-1:", s.rows.filter((r) => r.kind === "rej"), (r) => (r.p.dir < 0 ? "Credit note " : "Invoice ") + r.no + " dated " + d(r.date) + ", tax " + taxOf(r.pTax) + (r.remarks ? " (" + r.remarks + ")" : "")],
    ["Documents in our GSTR-2B that are not in our books. Please check them and correct or cancel them in your GSTR-1A / GSTR-1:", s.rows.filter((r) => r.kind === "2b"), (r) => r.no + " dated " + d(r.date) + ", tax " + taxOf(r.pTax)],
  ].filter((p) => p[1].length);
  let t = "Dear " + (s.party || "Sir/Madam") + ",\n\nWe are " + (co.name || "") + (g ? " (GSTIN " + g + ")" : "") + ". Our GST credit depends on your returns, so please look at the following:\n";
  parts.forEach(([h, list, f], i) => { t += "\n" + (i + 1) + ". " + h + "\n" + list.map((r, j) => "   " + (j + 1) + ". " + f(r)).join("\n") + "\n"; });
  t += "\nThe last date for us to take this credit is 30 November after the end of the year of each invoice. Please confirm once reported.\n\nRegards,\n" + (co.name || "");
  return t;
}

// Take now's month, the ITC decision with the filed months kept as they are, and the check's words: ITCLock (src/js/47,
// legacy.js), shared with the GST screens' checks
const toYm = (...a) => ITCLock.toYm(...a), lockW = (reg, r, s1) => ITCLock.w(reg, r, s1), withS = (r, o) => Object.assign({}, r.s || {}, o);
// ---------- what the screens, the Excel and the tests use
export const ITCF = {
  DECS, DEC_LABEL, LINES, LINE_LABEL, CHIPS, HEADS, ELIG, ELIG_LABEL, credit, shown, effect, revEffect,
  // the line a bill of the books is decided on (the input register's Eligible?), and its eligibility set by a person
  lineOfDoc(reg, id) { const m = model(reg); if (!m) return null; if (!m.byDoc) { m.byDoc = new Map(); m.rows.forEach((r) => { if (!r.fixed) (r.docs || []).forEach((d) => { if (!m.byDoc.has(d.id)) m.byDoc.set(d.id, r); }); }); } return m.byDoc.get(id) || null; },
  setElig(reg, r, el) { if (r.cn && el !== r.defE) { toast(NOTE_WHY); return false; } const w = lockW(reg, r, withS(r, { el: el === r.defE ? "" : el })); if (w) { toast(w); return false; } ITCDec.setEl(reg, r.key, el === r.defE ? "" : el, r.s, fpOf(r)); return true; },
  rows(reg) { const m = model(reg); return m ? m.rows : []; },
  month(reg, M) { return month(reg, M); },
  rowByTagKey(reg, k) { const m = model(reg); return m ? m.byTag.get(k) || null : null; },
  row(reg, key) { const m = model(reg); return m ? m.rows.find((r) => r.key === key) || null : null; },
  letters(reg, rows) { return lettersOf(reg, rows); },
  // the figures of table 4 for the month, as GSTR-3B has them
  table4(reg, ym) {
    const t = GSTR.threeB(ym, reg), g = (o) => heads(o || z());
    const A = [["4A1", g(t.impGoods)], ["4A2", g(t.impServ)], ["4A3", g(t.rcmIn)], ["4A4", g(t.isd)], ["4A5", g(t.other)]];
    const sumA = A.reduce((a, [, x]) => add(a, x), z());
    return { t, lines: A.concat([["4A", sumA], ["4B1", g(t.rev1)], ["4B2", g(t.rev2)], ["4C", g(t.netItc)], ["4D1", g(t.reclaim)], ["4D2", g(t.na)]]) };
  },
  // a line's decision, set from the screen or the Excel (M: the month on screen; "Take now": toYm above). A line whose
  // credit is in a filed 3B, or that would go into one, is left as it is: lock says why (GSTLock, src/js/47)
  // (each kept with the line's kind, k: a Take now on a pair whose match is gone is FinCom's proposal again; why: the words)
  decide(reg, rows, code, ym, M) {
    const k = {}; rows.forEach((r) => { k[r.key] = Object.assign({ k: r.kind }, fpOf(r)); });
    const x = ITCLock.decide(reg, rows, code, ym, M, (keys, to) => ITCDec.set(reg, keys, code, to, k)), r0 = x.refused.find((r) => code && !(r.allow || []).includes(code));
    if (r0) x.why = whyNot(r0, code);
    return x;
  },
  whyNot, fpOf, Freeze, filedFigs, T4L,
  // the decisions kept that no line of the registration reads now (a bill deleted in Tally, or its number or supplier
  // changed): [{id, d, at}], to check (nothing is dropped in silence)
  orphans(reg) {
    const m = model(reg); if (!m) return [];
    const ks = new Set(); m.rows.forEach((r) => { ks.add(r.key); r.alt.concat(r.xk || []).forEach((k) => ks.add(k)); });
    const mine = ((S.books || {}).itcDec) || {}, pre = (reg || "") + "|";
    return Object.keys(mine).filter((id) => id.indexOf(pre) === 0 && !ks.has(id.slice(pre.length)) && mine[id] && (mine[id].d || mine[id].el))
      .map((id) => ({ id, key: id.slice(pre.length), d: mine[id].d, el: mine[id].el, at: mine[id].at || "" }));
  },
  // fn() with every month's figures as the books work them out (the checks of what a change would move: GSTLock.t4)
  raw(fn) { rawN++; GSTR._carry = null; try { return fn(); } finally { rawN--; GSTR._carry = null; } },
  // the filed months the lines of month M touch (each line's month in the books and in 2B, its credit month now and as
  // FinCom proposes) whose figures worked out now differ from the filed ones: [{ym, src, diff, conflict, lines}], lines:
  // those that touch the month with a decision kept after it was filed, or one that does not apply as made
  filedChecks(reg, M) {
    const m = model(reg); if (!m || typeof GSTLock !== "object" || !GSTLock.filed || !GSTLock.any(reg)) return [];
    const key = [ITCDec.sig(), filedSig(S.books || {}, reg), M, (S.books || {}).mapV || 0, JSON.stringify(((S.books || {}).gstSet || {})[reg] || {})].join("|");
    if (m.fc && m.fc.key === key) return m.fc.v;
    const rows = month(reg, M).rows, at = (r) => Date.parse((r.s && r.s.at) || "") || 0, per = (f) => (GSTLock.per ? GSTLock.per(reg, f) : f);
    const tm = (r) => [r.bm, r.tm, r.e.C, credit(r, null).C].concat(Object.keys(r.booksBy || {}), Object.keys(r.blkBy || {})).filter(Boolean);
    // every period: those the lines touch, the books' months (a period with no lines too), and those with figures held
    const fz = Object.keys(((S.books || {}).reco2b) || {}).filter((k) => k.indexOf("t4|" + reg + "|") === 0).map((k) => k.split("|")[2]);
    const ms = new Set(GSTR.months().concat(fz)); rows.forEach((r) => { if (!r.fixed) tm(r).forEach((x) => ms.add(x)); });
    const v = Array.from(new Set(Array.from(ms).map(per))).sort().filter((f) => markOf(reg, f)).map((f) => {
      const t = quarterOf(reg, f) && typeof GSTQ === "object" ? GSTQ.threeBQ(f, reg) : GSTR.threeBm(f, reg), x = t && t.itcFiled; if (!x) return null;
      const since = Date.parse(x.at || "") || 0, all = m.rows.filter((r) => !r.fixed && tm(r).some((y) => per(y) === f));
      return Object.assign({}, x, { label: perW(reg, f), lines: all.filter((r) => (r.s && r.s.src === "you" && at(r) > since) || r.amb || r.nota || (r.e && (r.e.drop || r.e.hold))) }); }).filter(Boolean);
    // figures held for a month that is no longer a period of its own (the client set to QRMP since): said
    fz.filter((f) => per(f) !== f && Freeze.items(reg, f).length).forEach((f) => v.push({ ym: f, label: lab(f), diff: {}, lines: [], note: "This month was filed as a monthly return; the client is now set to QRMP — check the setting" }));
    m.fc = { key, v };
    return v;
  },
  // a QRMP quarter filed: its quarter-end month (else ""), for the views that add the months up (MIS)
  qFiled(reg, ym) { if (!quarterOf(reg, ym) || typeof GSTLock !== "object" || !GSTLock.per) return ""; const q = GSTLock.per(reg, ym); return markOf(reg, q) ? q : ""; },
  canChoose, markOf, qW,
  // the filing date typed for a period (where FinCom asks for it: an ARN with no date), never one in the future
  setFiledOn(reg, per, d) { if (!canChoose()) return { ok: false, why: "Only the owner or staff can type the date a return was filed." }; if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return { ok: false, why: "Type the date the return was filed." }; if (d > todayI()) return { ok: false, why: "A filing date can't be in the future." }; GSTF.rec(per, reg).r3b = d; GSTR._carry = null; keep(); return { ok: true }; },
  logSent(reg, key) { if (typeof ITCT !== "object") return; const st = ITCT.store(reg); st.sent[key] = (st.sent[key] || []).concat([ITCT.today()]); saveBooks(); },
  // ---- the Excel's data (the workbook itself is screens/gst/itcExcel.js, with ExcelJS)
  months(M) { const all = GSTR.months(), out = new Set(all); for (let i = 0, y = +M.slice(0, 4), m = +M.slice(4); i < 15; i++) { out.add(y + String(m).padStart(2, "0")); m++; if (m > 12) { m = 1; y++; } } return Array.from(out).sort(); },
  excelData(reg, M) {
    const mo = month(reg, M), t = GSTR.threeB(M, reg), A = Adj.sum(reg, M), g = (o) => heads(o || z());
    const base = t.itcBase || z(), lines = mo.rows.slice().sort((a, c) => String(a.party || "").localeCompare(String(c.party || "")) || String(a.date || "").localeCompare(String(c.date || "")));
    const reclaim = g(t.reclaim), iT = isdTest();
    const sansAdj = (o, k) => sub(g(o), A[k]);
    return {
      reg, M, label: lab(M), gstin: (GSTR.gstins(S.books) || []).find((x) => x.slice(0, 2) === reg) || "", client: ((typeof CO === "function" && CO()) || {}).name || "", cid: S.coId || "",
      months: this.months(M).map((m) => [m, lab(m)]), decs: DECS, lines: LINES,
      rows: lines.map((r) => ({ key: r.key, chip: r.chip, status: (CHIPS.find((c) => c[0] === r.chip) || [])[1] || "", kind: r.fixed ? "fixed" : r.kind, party: r.party || "", gstin: r.gstin || "",
        no: r.no || "", bookNo: r.bookNo || "", date: r.date || "", bm: lab(r.bm), tm: lab(r.tm), bTax: g(r.bTax), pTax: g(r.pTax), dec: r.show.code ? DEC_LABEL[r.show.code] : "", takeIn: lab(r.show.ym), note: (r.s && r.s.note) || "",
        def: lab(r.def), booksM: g((r.booksBy || {})[M]), lower: g(r.lower), full: g(r.full), later: g(r.laterAmt), defAmt: g(r.defAmt), fixed: r.fixed || "", na: r.na || "", allow: r.allow,
        eff: g(r.eff), line: isdRow(r, iT) ? "4A4" : "4A5", elig: r.fixed ? "" : ELIG_LABEL[r.el] || "", defE: r.fixed ? "" : ELIG_LABEL[r.defE] || "Eligible", def2: lab(r.def2), blkM: g((r.blkBy || {})[M]), rev: g(r.rev) })),
      base: { "4A5": base, reclaim, "4A4": g(t.itcBaseIsd || t.isd), "4A1": sansAdj(t.impGoods, "4A1"), "4A2": sansAdj(t.impServ, "4A2"), "4A3": sansAdj(t.rcmIn, "4A3"), "4B1": sub(sansAdj(t.rev1, "4B1"), g((t.itcRev || {}))), "4B2": sansAdj(t.rev2, "4B2"), "4D2": sansAdj(t.na, "4D2") },
      adj: Adj.list(reg, M).map((a) => ({ id: a.id, line: a.line, head: a.head, amt: a.amt, reason: a.reason })),
      table4: this.table4(reg, M).lines,
      inreg: typeof inregRows === "function" ? (() => { const keep = S.inregScope; S.inregScope = "month"; try { return inregRows(S.books).rows; } finally { S.inregScope = keep; } })().map((x) => {
        // the input register's bill and the line it is decided on (its first bill: the others say so)
        const r = mo.rows.find((y) => !y.fixed && (y.docs || []).some((d) => d.id === x.id)), first = r && r.docs[0].id === x.id;
        const itc = r ? (r.e.C === M ? "Take now" : r.e.C && r.e.C > M ? "Later month" : "Do not take") : "";
        return Object.assign({}, x, r ? { key: first ? r.key : "", with: first ? "" : "decided with " + (r.docs[0].no || ""), elig: ELIG_LABEL[r.el] || "", itc, takeIn: itc === "Later month" ? lab(r.e.C) : "", note: (r.s && r.s.note) || "" } : { key: "" });
      }) : [],
    };
  },
  // the input register's "ITC to take" for a line in month M (the 2B reconciliation's Decision in three words)
  // what an Excel brought back would change: {changes: [{r, from, to}], notes, eligs: [{r, from, to}], fields: [{r, field, from,
  // to}], unknown: [rows], missing: [rows], refused: [{r, why}], adj: {add, edit, del, bad}}. The 2B reconciliation sheet
  // gives each line's Decision, month, note and eligibility; the input register sheet the same for its bills where it was
  // changed there (its hidden copy of what was exported says so); changed differently in both: refused
  preview(reg, M, x) {
    const mo = month(reg, M), byKey = new Map(mo.rows.map((r) => [r.key, r])), seen = new Set(), unknown = [], refused = [];
    const codeOf = (l) => { const f = DECS.find(([, w]) => w.toLowerCase() === String(l || "").trim().toLowerCase()); return f ? f[0] : l ? null : ""; };
    const ymOf = (l) => { if (!l) return ""; const s = String(l).trim(), f = this.months(M).find((m) => lab(m).toLowerCase() === s.toLowerCase() || m === s); return f || null; };
    const elOf = (l) => { const t = String(l || "").trim().toLowerCase(); if (!t) return ""; const f = ELIG.find(([k, w]) => w.toLowerCase() === t || k === t); return f ? f[0] : null; };
    const want = new Map(), curOf = (r) => ({ code: r.show.code, ym: r.show.ym || "", note: (r.s && r.s.note) || "", el: r.el || "" });
    const W = (r) => { if (!want.has(r.key)) want.set(r.key, Object.assign({ from2b: {} }, curOf(r))); return want.get(r.key); };
    const decide = (r, code, ym, where) => {
      if (code === null) return "“" + where + "” is not one of the choices";
      if (ym === null) return "the month is not a month";
      if (code && !(r.allow || []).includes(code)) return whyNot(r, code);
      if (code === "later" && ym && ym <= M && r.show.code !== "later") return "Take in a later month: the month " + lab(ym) + " is not after " + lab(M);
      return "";
    };
    (x.rows || []).forEach((y) => {
      const r = byKey.get(y.key);
      if (!r) { unknown.push(y); return; }
      seen.add(y.key);
      const code = codeOf(y.dec), ym = ymOf(y.takeIn), why = decide(r, code, ym, y.dec);
      const w = W(r);
      if (why) refused.push({ r, why });
      else { w.code = code === "later" && !ym ? "later" : code; w.ym = code === "later" ? ym : ""; w.from2b.dec = w.code !== curOf(r).code || w.ym !== curOf(r).ym; }
      if (y.note != null) { w.note = String(y.note || ""); w.from2b.note = w.note !== curOf(r).note; }
      if (y.elig != null && !r.fixed) { const el = elOf(y.elig); if (el === null) refused.push({ r, why: "“" + y.elig + "” is not Eligible, Ineligible 17(5) or Not ours" }); else if (r.cn && (el || r.defE) !== r.defE) refused.push({ r, why: NOTE_WHY }); else { w.el = el || r.defE; w.from2b.el = w.el !== curOf(r).el; } }
    });
    (x.inreg || []).forEach((y) => {
      if (!y.key) return;
      const r = byKey.get(y.key);
      if (!r) { unknown.push(y); return; }
      seen.add(y.key);
      const w = W(r), ex = y.x || {};
      if (String(y.elig || "") !== String(ex.elig || "") && !r.fixed) {
        const el = elOf(y.elig);
        if (el === null) refused.push({ r, why: "“" + y.elig + "” is not Eligible, Ineligible 17(5) or Not ours" });
        else if (w.from2b.el && w.el !== (el || r.defE)) refused.push({ r, why: "eligibility changed differently in the 2B reconciliation and the input register" });
        else w.el = el || r.defE;
      }
      if (String(y.itc || "") !== String(ex.itc || "") || String(y.takeIn || "") !== String(ex.takeIn || "")) {
        const t = String(y.itc || "").trim().toLowerCase(), ym = ymOf(y.takeIn);
        const code = t === "take now" ? (r.kind === "books" ? "booksnow" : "now") : t === "later month" ? "later" : t === "do not take" ? "reverse" : t === "" ? "" : null;
        const why = decide(r, code, ym, y.itc), to = { code: code === "later" && !ym ? "later" : code, ym: code === "later" ? ym || "" : "" };
        if (why) refused.push({ r, why });
        else if (w.from2b.dec && (w.code !== to.code || w.ym !== to.ym)) refused.push({ r, why: "the decision changed differently in the 2B reconciliation and the input register" });
        else { w.code = to.code; w.ym = to.ym; }
      }
      if (String(y.note || "") !== String(ex.note || "")) {
        if (w.from2b.note && w.note !== String(y.note || "")) refused.push({ r, why: "the note changed differently in both sheets" });
        else w.note = String(y.note || "");
      }
    });
    const changes = [], notes = [], eligs = [], fields = [];
    want.forEach((w, k) => {
      const r = byKey.get(k), c = curOf(r);
      const lk = (w.code !== c.code || (w.ym || "") !== (c.ym || "") || (!r.fixed && w.el !== c.el)) && lockW(reg, r, withS(r, { d: w.code, ym: toYm(reg, r, w.code, w.ym, M), el: w.el === r.defE ? "" : w.el }));
      if (lk) { refused.push({ r, why: lk }); w.code = c.code; w.ym = c.ym; w.el = c.el; }
      if (w.code !== c.code || (w.ym || "") !== (c.ym || "")) { changes.push({ r, from: { code: c.code, ym: c.ym }, to: { code: w.code, ym: w.ym } }); fields.push({ r, field: "Decision", from: c, to: w }); }
      if (w.note !== c.note) { notes.push({ r, note: w.note }); fields.push({ r, field: "Note", from: c.note, to: w.note }); }
      if (!r.fixed && w.el !== c.el) { eligs.push({ r, from: c.el, to: w.el }); fields.push({ r, field: "Eligible?", from: ELIG_LABEL[c.el] || "", to: ELIG_LABEL[w.el] || "" }); }
    });
    const missing = mo.rows.filter((r) => !seen.has(r.key));
    const cur = Adj.list(reg, M), byId = new Map(cur.map((a) => [a.id, a])), aseen = new Set(), adj = { add: [], edit: [], del: [], bad: [] };
    (x.adj || []).forEach((a, i) => {
      if (!a.line && !a.head && !N(a.amt) && !String(a.reason || "").trim()) return;
      const lineK = (LINES.find(([k, l]) => l === a.line || k === a.line) || [])[0] || "", headK = (HEADS.find(([k, l]) => l.toLowerCase() === String(a.head || "").toLowerCase() || k === a.head) || [])[0] || "";
      const v = { line: lineK, head: headK, amt: a.amt, reason: a.reason || "" }, why = Adj.problem(v);
      if (why) { adj.bad.push({ row: a.row || i + 2, why }); return; }
      const was = a.id && byId.get(a.id);
      if (a.id && !was) { adj.bad.push({ row: a.row || i + 2, why: "its hidden ID is not one of this month's adjustments" }); return; }
      if (was) { aseen.add(a.id); if (was.line !== v.line || was.head !== v.head || R(was.amt) !== R(N(v.amt)) || was.reason !== String(v.reason).trim()) adj.edit.push(Object.assign({ id: a.id, was }, v)); }
      else adj.add.push(v);
    });
    cur.forEach((a) => { if (!aseen.has(a.id)) adj.del.push(a); });
    return { changes, notes, eligs, fields, unknown, missing, refused, adj, final: x.final || null };
  },
  // Apply: every decision, month, note and adjustment as in the file
  applyImport(reg, M, pv) {
    const b = S.books, at = new Date().toISOString(), by = who();
    b.itcDec = Object.assign({}, b.itcDec || {});
    pv.changes.forEach(({ r, to }) => {
      const id = (reg || "") + "|" + r.key, was = b.itcDec[id] || {};
      const ym = toYm(reg, r, to.code, to.ym, M);
      b.itcDec[id] = Object.assign({}, was, Object.assign({ d: to.code || "", ym, at, by, from: "excel", k: r.kind }, fpOf(r)));
      if (was.note == null && r.s && r.s.note) b.itcDec[id].note = r.s.note;
    });
    pv.notes.forEach(({ r, note }) => {
      const id = (reg || "") + "|" + r.key, was = b.itcDec[id];
      if (was) b.itcDec[id] = Object.assign({}, was, { note });
      else { const sh = r.s && r.s.d ? { d: r.s.d, ym: r.s.ym || "", k: r.s.k } : { d: "", ym: "" }; b.itcDec[id] = Object.assign(sh, { note, at: (r.s && r.s.at) || at, by }, fpOf(r)); }
    });
    (pv.eligs || []).forEach(({ r, to }) => {
      const id = (reg || "") + "|" + r.key, was = b.itcDec[id];
      const el = to === r.defE ? "" : to;
      if (was) b.itcDec[id] = Object.assign({}, was, { el, elAt: at });
      else { const sh = r.s && r.s.d ? { d: r.s.d, ym: r.s.ym || "", note: r.s.note || "", k: r.s.k } : { d: "", ym: "" }; b.itcDec[id] = Object.assign(sh, { el, elAt: at, at: (r.s && r.s.at) || at, by }, fpOf(r)); }
    });
    pv.adj.add.forEach((a) => Adj.save(reg, M, a));
    pv.adj.edit.forEach((a) => Adj.save(reg, M, a, a.id));
    pv.adj.del.forEach((a) => Adj.remove(a.id, "taken out in the Excel brought back"));
    saveBooks();
  },
};
Object.assign(globalThis, { ITCF, ITCAdj: Adj });
