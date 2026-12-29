// GST › What to fix › Missing HSN, fixed on the page (next-gst-fixhere; the owner, 18-Dec-2026: "there should be option to
// put hsn here only for single as well as multiple invoices... so that error can be resolved").
//   - By sales ledger: the invoices with no HSN grouped by the ledger of their value lines (the sales ledger, or the one
//     inside each item), so one code fixes every invoice of that ledger ("1,755 invoices use 3 sales ledgers: fill 3
//     codes"). Kept as b.map[ledger].hsnFix = {code, by, at, amend}: the ledger map is one of BOOKS_KEYS (saved with the
//     client's books, synced, and in the gst-run function's ctx) and Books.mapLedgers keeps it when the books are read
//     again; the ledger page's Undo leaves it as it is (LedPage.restore, src/js/99).
//   - By invoice: tick one, many, or Select all (of the filter), type the code, Apply: b.gstPosFix[id].hsn, beside the
//     entry's place of supply and B2C summary mark (PosPick.jsx).
//   - Books.hsnFix (server/_shared/gst3b.js) uses them only on an entry with no HSN from Tally on any line (hsnNone below:
//     the entries this list shows): the ledger's code first; the invoice's own only on lines whose ledger has none, or
//     over it when given so ("replaces the ledger code ... on this invoice"); and never on a line whose kind Tally gives
//     and is the other one (a goods HSN on a Services line, a SAC on a Goods line): that line stays listed. A ledger
//     with Goods and Services lines (in any month or registration) is asked an HSN for its Goods lines and a SAC for its
//     Services lines (hsnFix {code, sac}). Tally's own HSN, when the books read again carry one, always wins. GSTR-1
//     table 12 uses it.
//   - The code is checked: digits only; HSN of 4, 6 or 8 digits whose first two (the chapter) are 01 to 98, not 77; SAC
//     of 6 digits starting 99; and at least 6 digits unless last year's turnover is known to be up to Rs 5 crore
//     (notification 78/2020): the figure typed in GST settings, else the one worked out from the books (said so). Its
//     existence in the GST HSN list is not checked (the page says so). A ledger's code serves every year: a code shorter than a later year needs is listed again
//     under Missing HSN (GSTR.checksMonth), where the same boxes replace it.
//   - A month whose GSTR-1 is filed, of any registration the change reaches: asked first (GSTLock), and the months are
//     kept on the fix (amend) and said: the change belongs in the next return's amendment, which FinCom does not make
//     for table 12 yet.
//   - The code suggested is the one Tally gives most often on the same ledger's other sales.
//   - Nothing is written to Tally: no approved bridge request alters a ledger's or stock item's HSN (fixalter.go alters a
//     ledger's GST registration or PAN and a voucher's number, place of supply or GSTIN only). Each fix says so.
// Fast on thousands of rows: the rows and groups are worked out once per change of the books (useMemo), the suggestions
// once per entries, Find waits for typing to pause, 100 rows a page, and nothing calls the server.
/* global askConfirm, auditEvent, S, Books, GSTLock, GSTR, GSTF, saveBooks, render, whoAmI, Cloud, INR, r2, num, fmtDate, tallyDate */
import { useState, useMemo, useEffect } from "react";

export const HSN_MISSING = "Outward invoices with no HSN";
const PAGE = 100;
const money = (v) => "₹" + INR.format(r2(v || 0));
const day = (d) => (d ? fmtDate(tallyDate(d)) : "");
const plural = (n, w) => n.toLocaleString("en-IN") + " " + w + (n === 1 ? "" : "s");
const amountOf = (d) => (d.total != null ? d.total : num(d.taxable) + num(d.igst) + num(d.cgst) + num(d.sgst) + num(d.cess));
const who = () => (typeof whoAmI === "function" ? whoAmI() : (typeof Cloud === "object" && Cloud.st && Cloud.st.email) || "");
const isServ = (t) => /serv/i.test(String(t || ""));

// the least number of digits the return needs: 4 only when last year's turnover is up to Rs 5 crore, else 6. The figure
// typed in GST settings, else the one worked out from the books (GSTF.aato, as the list's check reads it: GSTR.checksMonth,
// src/js/12; from: "typed" | "books" | "" not known)
export function hsnMinDigits(ym) {
  try {
    const fy = GSTF.fyOf(String(ym)), typed = num(((S.books || {}).gstAato || {})[fy]), v = typed || num((GSTF.aato(fy) || {}).v);
    return { min: v > 0 && v <= 5e7 ? 4 : 6, known: v > 0, aato: v, from: typed ? "typed" : v ? "books" : "" };
  } catch (e) { return { min: 6, known: false, aato: 0, from: "" }; }
}

// an HSN or SAC code as typed: {ok, code, sac} or {ok: false, why}
export function hsnCheck(typed, min, known) {
  const c = String(typed == null ? "" : typed).replace(/[\s.]/g, "");
  if (!c) return { ok: false, why: "Type the HSN or SAC code." };
  if (!/^\d+$/.test(c)) return { ok: false, why: "An HSN or SAC code is digits only." };
  if (/^99/.test(c)) {
    if (c.length !== 6) return { ok: false, why: "A SAC (services) code is 6 digits starting with 99, e.g. 998314." };
    return { ok: true, code: c, sac: true };
  }
  if (![4, 6, 8].includes(c.length)) return { ok: false, why: "An HSN code is 4, 6 or 8 digits." };
  const ch = +c.slice(0, 2);
  if (ch < 1 || ch > 98 || ch === 77) return { ok: false, why: "The first two digits are the chapter: 01 to 98 (77 is not used)." };
  if (c.length < (min || 6)) return { ok: false, why: known === false ? "Last year's turnover is not known, so at least 6 digits. Enter last year's turnover in GST settings to allow 4." : "Turnover last year was above ₹5 crore, so the return needs at least " + min + " digits." };
  return { ok: true, code: c, sac: false };
}

// an entry a code typed here can serve: a sale or sales note of table 12 (not non-GST) with no HSN from Tally on any line
// (as Books.hsnFix asks)
export const hsnNone = (v) => !(v.hsn || []).length && !(v.ent || []).some((e) => e.h) && Books.isSale(v) && Books.supplyClass(v) !== "nongst";
// the value lines of such an entry, as GSTR's lines read them (Books.linesNow): not the party, no tax, TDS, TCS, bank or
// round-off ledger, and not an ineligible-credit ledger (those lines never carry an HSN)
const valLines = (v) => {
  if (!hsnNone(v)) return [];
  const pe = new Set(Books.partyEnts(v));
  return (v.ent || []).filter((e) => !pe.has(e) && !e.h && !Books.ledgerOf(e.l).kind);
};
// the ledgers of its value lines no code serves yet; withFix: also those a code typed here serves
export function hsnLedgers(v, withFix) {
  const out = [];
  valLines(v).forEach((e) => { if (!out.includes(e.l) && (withFix || !Books.hsnFix(v, e))) out.push(e.l); });
  return out;
}
// how many value lines are Goods and Services (Tally gives the kind on an item invoice; a line of no kind counts in
// neither): of an entry's lines whose ledger has no code (an invoice's own code goes only there), or all of them (over)
const lineKind = (v, e) => e.sp || v.supply || "";
function kindsOf(v, all) {
  const m = (S.books || {}).map || {}, k = { g: 0, s: 0 };
  valLines(v).forEach((e) => { if (!all && (m[e.l] || {}).hsnFix) return; const t = lineKind(v, e); if (t) { if (isServ(t)) k.s++; else k.g++; } });
  return k;
}

// the code Tally gives most often on each ledger's sales: {ledger: [[code, invoices], ...]}, kept while the entries are
// the same array
const SUG = new WeakMap();
export function hsnSuggest(b) {
  const V = (b && b.vouchers) || [];
  let s = SUG.get(V);
  if (s) return s;
  const m = {};
  V.forEach((v) => {
    if (!v || v.cancel || !Books.isSale(v)) return;
    const seen = new Set();
    (v.ent || []).forEach((e) => { if (e.h && /^\d{4,8}$/.test(e.h) && !seen.has(e.l + "|" + e.h)) { seen.add(e.l + "|" + e.h); const x = (m[e.l] = m[e.l] || {}); x[e.h] = (x[e.h] || 0) + 1; } });
  });
  s = {};
  Object.keys(m).forEach((l) => { s[l] = Object.entries(m[l]).sort((a, c) => c[1] - a[1]); });
  SUG.set(V, s);
  return s;
}

// the GSTR-1 months already filed among these entries, of every registration they are of: [{reg, ym}]
export function hsnFiled(vs) {
  if (typeof GSTLock !== "object" || !GSTLock.filed) return [];
  const seen = new Set(), out = [];
  vs.forEach((v) => {
    const reg = (typeof GSTR === "object" && GSTR.regOf ? GSTR.regOf(v) : "") || "", ym = String(v.date || "").slice(0, 6), k = reg + "|" + ym;
    if (!ym || seen.has(k)) return; seen.add(k);
    try { if (GSTLock.filed(reg, ym, "r1")) out.push({ reg, ym }); } catch (e) { /* not known: open */ }
  });
  return out.sort((a, c) => (a.reg + a.ym).localeCompare(c.reg + c.ym));
}
const filedWords = (f) => f.map((x) => GSTR.label(x.ym) + (x.reg ? " (" + x.reg + ")" : "")).join(", ");
// asked once for every filed month the change reaches, of every registration (as GSTLock.ask asks: Change anyway, with
// why); the audit trail keeps one line per registration with its months. go(amend) with those months, to be kept on the
// fix. Cancelled: nothing changes (the ticks stay)
const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function gate(vs, what, go) {
  const f = hsnFiled(vs);
  if (!f.length) return go([]);
  const w = "GSTR-1 is filed for " + filedWords(f) + ". The filed return is not changed: this change belongs in the next return's amendment (table 12), which FinCom does not make for HSN yet, so add it there yourself.";
  Promise.resolve(askConfirm({ title: "Change a filed month?", ok: "Change anyway",
    body: escH(w) + '<label class="f" style="margin-top:12px"><span>Why (kept in the audit trail)</span><input type="text" id="cbxWhy" autocomplete="off" aria-label="Why"></label>',
    read: () => ((document.getElementById("cbxWhy") || {}).value || "").trim(), validate: (d) => (d ? "" : "Say why: it is kept in the audit trail.") })).then((ans) => {
    if (!ans || !ans.ok) return;
    const regs = Array.from(new Set(f.map((x) => x.reg)));
    regs.forEach((reg) => { try { auditEvent("gst_filed_changed", { reg, months: f.filter((x) => x.reg === reg).map((x) => x.ym), what: what || "", why: w, reason: ans.data || "" }, S.coId); } catch (e) { /* the change still goes */ } });
    go(f);
  });
}
// the entries a ledger's code reaches: sales and sales notes (Books.isSale: credit notes and a debit note raised on a
// customer) with no HSN from Tally and a value line of that ledger, in every month and registration
const ledgerVs = (l) => ((S.books || {}).vouchers || []).filter((v) => v && !v.cancel && Books.isSale(v) && valLines(v).some((e) => e.l === l));
const byIds = (ids) => { const s = new Set(ids); return ((S.books || {}).vouchers || []).filter((v) => v && s.has(v.id)); };
const stamp = (code, amend) => Object.assign({ code: String(code), by: who(), at: new Date().toISOString() }, amend && amend.length ? { amend } : {});

// over: the invoices whose own code (typed here, too short for the year) the ledger's replaces (an invoice's own
// code is used before its ledger's, Books.hsnFix, so it is taken off them in the same save)
// sac: a ledger with Goods and Services lines: its code (an HSN) for the Goods lines, sac for the Services lines
export function hsnSaveLedger(l, code, over, sac) {
  if (!S.books || !l || !code) return;
  gate(ledgerVs(l), "HSN/SAC " + code + (sac ? " / " + sac : "") + " for " + l, (amend) => {
    const b = S.books; b.map = Object.assign({}, b.map || {});
    if (over && over.length) { const fx = (b.gstPosFix = Object.assign({}, b.gstPosFix || {})); over.forEach((id) => { if (!fx[id] || !fx[id].hsn) return; const o = Object.assign({}, fx[id]); delete o.hsn; if (o.pos || o.b2cs || o.tax || o.noAuto) fx[id] = o; else delete fx[id]; }); }
    b.map[l] = Object.assign({ n: 0 }, b.map[l] || {}, { hsnFix: Object.assign(stamp(code, amend), sac ? { sac: String(sac) } : {}) });
    b.mapV = (b.mapV || 0) + 1; saveBooks(); render();
  });
}
export function hsnClearLedger(l) {
  const b0 = S.books; if (!b0 || !b0.map || !b0.map[l] || !b0.map[l].hsnFix) return;
  gate(ledgerVs(l), "HSN/SAC cleared for " + l, () => {
    const b = S.books; b.map = Object.assign({}, b.map); const m = (b.map[l] = Object.assign({}, b.map[l])); delete m.hsnFix;
    b.mapV = (b.mapV || 0) + 1; saveBooks(); render();
  });
}
// over: the code replaces the ledgers' codes on these invoices (said so on the box, and only then)
export function hsnSaveEntries(ids, code, done, over) {
  if (!S.books || !ids.length || !code) return;
  gate(byIds(ids), "HSN/SAC " + code + (over ? " (over the ledger's code)" : ""), (amend) => {
    if (done) done();
    const b = S.books, fx = (b.gstPosFix = Object.assign({}, b.gstPosFix || {})), one = Object.assign(stamp(code, amend), over ? { over: true } : {});
    ids.forEach((id) => { if (id) fx[id] = Object.assign({}, fx[id] || {}, { hsn: one }); });
    saveBooks(); render();
  });
}
export function hsnClearEntries(ids) {
  if (!S.books || !S.books.gstPosFix) return;
  gate(byIds(ids), "HSN/SAC cleared", () => {
    const b = S.books, fx = (b.gstPosFix = Object.assign({}, b.gstPosFix));
    ids.forEach((id) => { if (!fx[id] || !fx[id].hsn) return; const o = Object.assign({}, fx[id]); delete o.hsn; if (o.pos || o.b2cs || o.tax || o.noAuto) fx[id] = o; else delete fx[id]; });
    saveBooks(); render();
  });
}

const TALLY_NOT = "FinCom cannot write an HSN to Tally yet: correct it there too when convenient, so the books match.";

// a code box with its check and Apply: one ledger's, or the ticked invoices'. kinds {g, s}: the lines the code goes on
// (a goods HSN is refused for Services lines and a SAC for Goods lines: Books.hsnFix would leave them uncoded). mixed: a
// ledger with both, asked an HSN and a SAC. covered [[ledger, code]]: ledgers of the ticked invoices that have a code
// (the invoice's own code goes only on the other lines, unless "replace" is ticked: over; kindsOver then counts)
const sayLines = (n) => (n === 1 ? "1 line is" : n + " lines are");
const codeShown = (f) => (f ? f.code + (f.sac ? " / " + f.sac : "") : "");
function CodeBox({ md, label, sugg, onApply, data, small, kinds, kindsOver, mixed, covered }) {
  const [t, setT] = useState(""), [t2, setT2] = useState(""), [over, setOver] = useState(false);
  const c = t ? hsnCheck(t, md.min, md.known) : null, c2 = mixed && t2 ? hsnCheck(t2, md.min, md.known) : null;
  const k = (over ? kindsOver : kinds) || { g: 0, s: 0 };
  // mixed: the first box takes the HSN of the Goods lines, the second the SAC of the Services lines
  const off = !c || !c.ok ? 0 : mixed ? (c.sac ? k.g : 0) : c.sac ? k.g : k.s;
  const off2 = mixed && c2 && c2.ok && !c2.sac ? k.s : 0;
  const ready = c && c.ok && !off && (!mixed || (c2 && c2.ok && !off2));
  const apply = () => { if (ready) { onApply(c.code, mixed ? c2.code : "", over); setT(""); setT2(""); setOver(false); } };
  const key = (e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } };
  return <div className={"hsn-box" + (small ? " sm" : "")} data-hsn-box={data} data-hsn-mixed={mixed ? "1" : undefined}>
    {mixed && <span className="note hsn-mixed" data-hsn-mixed-say="">This ledger has Goods lines ({k.g}) and Services lines ({k.s}): give an HSN for the Goods lines and a SAC for the Services lines.</span>}
    <label className="hsn-l">{mixed ? "HSN for its Goods lines" : label}
      <input type="text" inputMode="numeric" className="hsn-q" data-hsn-q={data} value={t} placeholder={md.min > 4 ? "6 or 8 digits, e.g. 851712" : "e.g. 8517 or 998314"} autoComplete="off" maxLength={10}
        aria-label={label} aria-invalid={c && !c.ok ? "true" : "false"} onChange={(e) => setT(e.target.value)} onKeyDown={key} /></label>
    {mixed && <label className="hsn-l">SAC for its Services lines
      <input type="text" inputMode="numeric" className="hsn-q" data-hsn-q2={data} value={t2} placeholder="99xxxx, e.g. 998314" autoComplete="off" maxLength={10}
        aria-invalid={c2 && !c2.ok ? "true" : "false"} onChange={(e) => setT2(e.target.value)} onKeyDown={key} /></label>}
    <button type="button" className="btn primary" data-hsn-apply={data} disabled={!ready} onClick={apply}>Apply</button>
    {covered && covered.length > 0 && <label className="pos-all hsn-over" data-hsn-over="">
      <input type="checkbox" checked={over} onChange={(e) => setOver(e.target.checked)} /> {over ? "Replaces" : "Replace"} the ledger code {covered.map(([l, f]) => codeShown(f) + " (" + l + ")").join(", ")} on {data === "tick" ? "these invoices" : "this invoice"}{over ? "" : ": not ticked, the code goes only on the lines whose ledger has no code"}</label>}
    {sugg && sugg.length > 0 && <span className="hsn-sug" data-hsn-sug={data}>Used on this ledger's other sales:{" "}
      {sugg.slice(0, 3).map(([code, n]) => <button key={code} type="button" className="linkbtn" data-hsn-use={code} title={"In Tally on " + plural(n, "sale")} onClick={() => setT(code)}>{code} <small>({n})</small></button>)}</span>}
    {c && !c.ok && <span className="hsn-bad" role="alert" data-hsn-why="">{c.why}</span>}
    {c2 && !c2.ok && <span className="hsn-bad" role="alert" data-hsn-why2="">{c2.why}</span>}
    {c && c.ok && <span className="hsn-ok note" data-hsn-okmsg="">{c.sac ? "SAC (services)" : "HSN (goods)"} {c.code}</span>}
    {off > 0 && <span className="hsn-bad" role="alert" data-hsn-kind={off}>{sayLines(off)} marked {c.sac ? "Goods" : "Services"} in Tally{data.startsWith("led:") ? " (in any month)" : ""}, so a {c.sac ? "SAC" : "goods HSN"} cannot go on {off === 1 ? "it" : "them"}. Give a {c.sac ? "goods HSN" : "SAC"}{data.startsWith("led:") ? "" : ", or give each sales ledger its own code above"}.</span>}
    {off2 > 0 && <span className="hsn-bad" role="alert" data-hsn-kind2={off2}>The second code goes on the Services lines: give a SAC (99xxxx).</span>}
    <span className="note hsn-exists" data-hsn-exists="">FinCom checks the code's length and kind; check that it exists in the GST HSN list.</span>
  </div>;
}

// Find, applied once typing pauses (250 ms)
function useSettled(v, ms) {
  const [s, setS] = useState(v);
  useEffect(() => { const t = setTimeout(() => setS(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return s;
}

// the group's body: the ledgers, then the invoices with ticks, a filter and pages. The group also lists the entries whose
// code typed here is shorter than this year needs (GSTR.checksMonth): their ledgers are offered again, and a ledger's
// code then replaces the codes typed on those invoices (an invoice's own code is used before its ledger's)
export function HsnFix({ c, ym, docOf, openDoc }) {
  const [tick, setTick] = useState(() => new Set());
  const [q, setQ] = useState(""), [led, setLed] = useState(""), [pg, setPg] = useState(0);
  const qs = useSettled(q, 250);
  const b = S.books || {}, all = c.all || c.rows;
  const md = useMemo(() => hsnMinDigits(ym), [ym, b.gstAato, b.vouchers]); // eslint-disable-line react-hooks/exhaustive-deps
  const { rows, groups, none, market, short, tally } = useMemo(() => {
    const byId = new Map();
    (b.vouchers || []).forEach((v) => { if (v && v.id) byId.set(v.id, v); });
    // too short, as the list's check says: under 6 digits when last year's turnover (typed, else from the books) is above Rs 5 crore
    const six = md.known && md.min > 4, isShort = (d) => six && [d].concat(d.parts || []).some((q) => q.hsn && q.hsn.length < 6);
    const rows = all.map((x) => {
      const d = docOf(x), v = d.id ? byId.get(d.id) : null, own = v && hsnNone(v), l0 = own ? hsnLedgers(v) : [], short = !!v && !l0.length && isShort(d);
      // tally: the short code is Tally's own (the entry has an HSN from Tally): corrected in Tally, not here
      return { x, d, v, sh: short && own, tally: short && !own, leds: short && own ? hsnLedgers(v, true) : l0, };
    });
    const g = new Map();
    const fx0 = b.gstPosFix || {};
    rows.forEach((r) => r.leds.forEach((l) => { const o = g.get(l) || { l, ids: [], amt: 0, own: [] }; o.ids.push(r.d.id); if (r.sh && fx0[r.d.id] && fx0[r.d.id].hsn) o.own.push(r.d.id); o.amt += amountOf(r.d); g.set(l, o); }));
    return { rows, groups: Array.from(g.values()).sort((a, z) => z.ids.length - a.ids.length), none: rows.filter((r) => r.v && !r.tally && !r.leds.length).length, tally: rows.filter((r) => r.tally).length, market: rows.filter((r) => !r.v).length, short: rows.filter((r) => r.sh).length };
    // the books' entries, ledger map and corrections: a change of any is a new object (saveBooks)
  }, [b.vouchers, b.map, b.gstPosFix, all, md]); // eslint-disable-line react-hooks/exhaustive-deps
  const sug = hsnSuggest(b);
  // the kinds of each ledger's lines a ledger's code would reach: every entry with no HSN from Tally, in every month and
  // registration (Books.hsnFix reaches them all), not only this month's
  const kindsL = useMemo(() => {
    const m = {};
    (b.vouchers || []).forEach((v) => { if (!v || v.cancel) return; valLines(v).forEach((e) => { const t = lineKind(v, e); if (!t) return; const k = (m[e.l] = m[e.l] || { g: 0, s: 0 }); if (isServ(t)) k.s++; else k.g++; }); });
    return m;
  }, [b.vouchers]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = qs.trim().toLowerCase();
  const shown = useMemo(() => rows.filter((r) => (!led || r.leds.includes(led)) && (!t || [r.d.no, r.d.party, r.leds.join(" ")].some((s) => String(s || "").toLowerCase().includes(t)))), [rows, led, t]);
  const ids = new Set(rows.filter((r) => r.v && !r.tally).map((r) => r.d.id));
  const ticked = Array.from(tick).filter((id) => ids.has(id));
  const tk = rows.filter((r) => tick.has(r.d.id) && r.v), mapNow = b.map || {}, sum = (all) => tk.reduce((a, r) => { const k = kindsOf(r.v, all); return { g: a.g + k.g, s: a.s + k.s }; }, { g: 0, s: 0 });
  const tickKinds = sum(false), tickKindsAll = sum(true);
  const covered = Array.from(new Set(tk.flatMap((r) => valLines(r.v).map((e) => e.l)))).filter((l) => (mapNow[l] || {}).hsnFix).map((l) => [l, mapNow[l].hsnFix]);
  const shownIds = shown.filter((r) => r.v && !r.tally).map((r) => r.d.id), allOn = shownIds.length > 0 && shownIds.every((id) => tick.has(id));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), p = Math.min(pg, pages - 1), page = shown.slice(p * PAGE, p * PAGE + PAGE);
  const setOne = (id, on) => { const s = new Set(tick); if (on) s.add(id); else s.delete(id); setTick(s); };
  const setAll = (on) => { const s = new Set(tick); shownIds.forEach((id) => { if (on) s.add(id); else s.delete(id); }); setTick(s); };
  const turn = md.from === "books" ? (md.min > 4 ? "Based on turnover worked out from the books (" + money(md.aato) + "), above ₹5 crore: 6 digits at least" : "Based on turnover worked out from the books (" + money(md.aato) + "), up to ₹5 crore: 4 digits at least") + ". Type last year's turnover in GST settings to confirm."
    : md.known ? (md.min > 4 ? "Turnover last year above ₹5 crore: 6 digits at least." : "Turnover last year up to ₹5 crore: 4 digits at least.") : "Last year's turnover not known: 6 digits at least. Enter it in GST settings to allow 4.";
  return <div className="hsn-fix" data-hsn-fix="" data-hsn-short={short} data-hsn-min={md.min}>
    <h4 className="hsn-h">Fix here</h4>
    <p className="note" data-hsn-summary="">{plural(rows.length, "invoice")} {groups.length === 1 ? "use 1 sales ledger" : "use " + groups.length + " sales ledgers"} with no HSN: {groups.length === 1 ? "fill 1 code" : "fill " + groups.length + " codes"} to fix them all.</p>
    {short > 0 && <p className="note" data-hsn-short-say={short}>{plural(short, "invoice")} {short === 1 ? "carries" : "carry"} a code typed in FinCom shorter than this year needs: {"give the ledger a longer code (it replaces the codes typed on those invoices), or tick them and give them one."}</p>}
    {tally > 0 && <p className="note" data-hsn-tally-short={tally}>{plural(tally, "invoice")} {tally === 1 ? "carries" : "carry"} an HSN from Tally of fewer than 6 digits, which last year's turnover (above ₹5 crore) does not allow: correct it in Tally (Alter the stock item or sales ledger › HSN/SAC details).</p>}
    {market > 0 && <p className="note" data-hsn-markets={market}>{plural(market, "sale")} made in FinCom's Sales (marketplace) {market === 1 ? "is" : "are"} listed too: their HSN comes from the items in Sales, so give it there; a code here would not be used for them.</p>}
    {none > 0 && <p className="note" data-hsn-none={none}>{plural(none, "invoice")} with no sales ledger a code can go on: tick them below and give them a code.</p>}
    <p className="note" data-hsn-turn="">Or tick invoices below and give them a code of their own. {turn}</p>
    {groups.length > 0 && <div className="bk-tablewrap"><table className="bk-table tg-fit hsn-led" data-hsn-ledgers="">
      <thead><tr><th>Sales ledger</th><th className="n">Invoices</th><th className="n">Amount</th><th>HSN/SAC for all its invoices</th></tr></thead>
      <tbody>{groups.map((o) => <tr key={o.l} data-hsn-ledger={o.l} data-n={o.ids.length}>
        <td>{o.l}</td><td className="n">{o.ids.length.toLocaleString("en-IN")}</td><td className="n">{money(o.amt)}</td>
        <td><CodeBox md={md} small data={"led:" + o.l} label={"Code for " + o.l} sugg={sug[o.l]} kinds={kindsL[o.l]} mixed={!!(kindsL[o.l] && kindsL[o.l].g && kindsL[o.l].s)} onApply={(code, sac) => hsnSaveLedger(o.l, code, o.own, sac)} /></td></tr>)}</tbody>
    </table></div>}
    <div className="hsn-inv">
      <div className="hsn-filter" data-hsn-filter="">
        <label className="hsn-l">Find<input type="search" className="hsn-q" data-hsn-find="" value={q} placeholder="Number, party or ledger" onChange={(e) => { setQ(e.target.value); setPg(0); }} /></label>
        {groups.length > 1 && <label className="hsn-l">Sales ledger<select className="hsn-q" data-hsn-led-pick="" value={led} onChange={(e) => { setLed(e.target.value); setPg(0); }}>
          <option value="">All</option>{groups.map((o) => <option key={o.l} value={o.l}>{o.l} ({o.ids.length})</option>)}</select></label>}
        <label className="pos-all"><input type="checkbox" data-hsn-all="" checked={allOn} onChange={(e) => setAll(e.target.checked)} /> Select all {plural(shownIds.length, "invoice")}{t || led ? " found" : ""}</label>
      </div>
      {ticked.length > 0 && <CodeBox md={md} data="tick" kinds={tickKinds} kindsOver={tickKindsAll} covered={covered} label={"HSN/SAC for " + plural(ticked.length, "ticked invoice")} onApply={(code, sac, over) => hsnSaveEntries(ticked, code, () => setTick(new Set()), over)} />}
      <div className="bk-tablewrap"><table className="bk-table tg-fit" data-statement="" data-hsn-rows={shown.length}>
        <thead><tr><th className="dt">Date</th><th>Number</th><th>Party</th><th>Sales ledger</th><th className="n">Amount</th><th>Open</th></tr></thead>
        <tbody>{page.map(({ x, d, v, leds, tally }, i) => <tr key={d.id || i} data-fix-row="" data-id={d.id || ""}>
          <td className="dt">{d.id && v && !tally ? <label className="pos-tk"><input type="checkbox" data-hsn-tick={d.id} aria-label={"Tick " + (d.no || "the invoice")} checked={tick.has(d.id)} onChange={(e) => setOne(d.id, e.target.checked)} /> {day(d.date) || "—"}</label> : day(d.date) || "—"}</td>
          <td>{d.no || x.no || "—"}</td><td>{d.party || x.party || "—"}</td><td>{v ? leds.join(", ") || "—" : <span className="note" data-hsn-market="">A sale made in FinCom's Sales, not an entry of Tally: give its items an HSN in Sales; a code here would not be used.</span>}</td>
          <td className="n">{d.id ? money(amountOf(d)) : "—"}</td>
          <td>{d.date || d.id ? <button type="button" className="linkbtn" data-fix-open="" title="Open the entry in Look up" onClick={() => openDoc(d)}>Open the entry</button> : ""}</td></tr>)}</tbody>
      </table></div>
      {pages > 1 && <div className="hsn-pages" data-hsn-pages={pages}>
        <button type="button" className="btn" data-hsn-prev="" disabled={p === 0} onClick={() => setPg(p - 1)}>Previous</button>
        <span className="note">{(p * PAGE + 1).toLocaleString("en-IN")}–{Math.min(shown.length, p * PAGE + PAGE).toLocaleString("en-IN")} of {shown.length.toLocaleString("en-IN")}</span>
        <button type="button" className="btn" data-hsn-next="" disabled={p >= pages - 1} onClick={() => setPg(p + 1)}>Next</button></div>}
    </div>
  </div>;
}

// a fix's filed months, said: the change belongs in the next return's amendment
const Amend = ({ f }) => (f && f.amend && f.amend.length ? <span className="hsn-bad" data-hsn-amend={f.amend.length}> GSTR-1 already filed for {filedWords(f.amend)}: add this to the next return's amendment yourself (FinCom does not carry it there yet).</span> : null);

// what was fixed here, for the month: the ledgers' codes (used by its invoices) and the invoices' own, each with Clear
export function HsnFixed({ out }) {
  const b = S.books || {}, m = b.map || {}, fx = b.gstPosFix || {};
  const any = Object.keys(m).some((l) => m[l] && m[l].hsnFix) || Object.keys(fx).some((id) => fx[id] && fx[id].hsn);
  const { ls, led, own } = useMemo(() => {
    const led = {}, own = [];
    if (!any) return { ls: [], led, own };
    const byId = new Map();
    (b.vouchers || []).forEach((v) => { if (v && v.id) byId.set(v.id, v); });
    out.forEach((r) => {
      const v = r.id && byId.get(r.id); if (!v) return;
      const ls = hsnLedgers(v, true);
      if (!ls.length) return;
      if (fx[r.id] && fx[r.id].hsn) own.push(r);
      ls.forEach((l) => { if (m[l] && m[l].hsnFix) (led[l] = led[l] || []).push(r); });
    });
    return { ls: Object.keys(led).sort(), led, own };
  }, [out, m, fx, b.vouchers, any]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ls.length && !own.length) return null;
  return <div className="pos-fixed hsn-fixed" data-hsn-fixed={ls.length + own.length}>
    <h4>HSN/SAC set in FinCom</h4>
    <div className="hsn-st"><span className="hsn-tag ok" data-hsn-done="fincom">Fixed for GSTR-1 in FinCom</span> <span className="hsn-tag no" data-hsn-tally="no">Not changed in Tally</span></div>
    <p className="note">{TALLY_NOT}</p>
    <p className="note">If Tally later has an HSN on the entry, Tally's is used.</p>
    <ul>{ls.map((l) => <li key={l} data-hsn-fixed-ledger={l} data-n={led[l].length}>Sales ledger <b>{l}</b>: <b>{codeShown(m[l].hsnFix)}</b> on {plural(led[l].length, "invoice")} this month{" "}
      <button type="button" className="linkbtn pos-btn" data-hsn-clear-ledger={l} onClick={() => hsnClearLedger(l)}>Clear</button><Amend f={m[l].hsnFix} /></li>)}
      {own.map((r) => <li key={r.id} data-hsn-fixed-row={r.id}>{day(r.date)} · {r.no || "—"} · {r.party || "—"} · <b>{fx[r.id].hsn.code}</b>{fx[r.id].hsn.over ? <small className="nr"> over the ledger's code</small> : null}{" "}
        <button type="button" className="linkbtn pos-btn" data-hsn-clear={r.id} onClick={() => hsnClearEntries([r.id])}>Clear</button><Amend f={fx[r.id].hsn} /></li>)}</ul>
  </div>;
}
