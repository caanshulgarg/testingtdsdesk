// GST › What to fix › Missing HSN, fixed on the page (next-gst-fixhere; the owner, 18-Dec-2026: "there should be option to
// put hsn here only for single as well as multiple invoices... so that error can be resolved").
//   - By sales ledger: the invoices with no HSN grouped by the ledger of their value lines (the sales ledger, or the one
//     inside each item), so one code fixes every invoice of that ledger ("1,755 invoices use 3 sales ledgers: fill 3
//     codes"). Kept as b.map[ledger].hsnFix = {code, by, at}: the ledger map is one of BOOKS_KEYS (saved with the client's
//     books, synced, and in the gst-run function's ctx) and Books.mapLedgers keeps it when the books are read again.
//   - By invoice: tick one, many, or Select all (of the filter), type the code, Apply: b.gstPosFix[id].hsn, beside the
//     entry's place of supply and B2C summary mark (PosPick.jsx).
//   - Books.hsnFix (server/_shared/gst3b.js) gives a value line with no HSN from Tally the entry's code, else its
//     ledger's; Tally's own HSN, when the books read again carry one, always wins. GSTR-1 table 12 is worked out with it.
//   - The code is checked: digits only; HSN of 4, 6 or 8 digits whose first two (the chapter) are 01 to 98, not 77; SAC
//     of 6 digits starting 99; and at least 6 digits when the turnover of the year before was above Rs 5 crore
//     (notification 78/2020), 4 otherwise or when it is not known.
//   - The code suggested is the one Tally gives most often on the same ledger's other sales.
//   - Nothing is written to Tally: no approved bridge request alters a ledger's or stock item's HSN (fixalter.go alters a
//     ledger's GST registration or PAN and a voucher's number, place of supply or GSTIN only). Each fix says so.
// Fast on thousands of rows: the grouping is one pass over the month's rows, the suggestions one pass over the books
// (kept while the entries are the same), the table shows 100 rows a page, and nothing calls the server.
/* global S, Books, GSTLock, GSTF, EINV, saveBooks, render, whoAmI, Cloud, INR, r2, num, fmtDate, tallyDate */
import { useState } from "react";

export const HSN_MISSING = "Outward invoices with no HSN";
const PAGE = 100;
const money = (v) => "₹" + INR.format(r2(v || 0));
const day = (d) => (d ? fmtDate(tallyDate(d)) : "");
const plural = (n, w) => n.toLocaleString("en-IN") + " " + w + (n === 1 ? "" : "s");
const amountOf = (d) => (d.total != null ? d.total : num(d.taxable) + num(d.igst) + num(d.cgst) + num(d.sgst) + num(d.cess));
const who = () => (typeof whoAmI === "function" ? whoAmI() : (typeof Cloud === "object" && Cloud.st && Cloud.st.email) || "");

// the least number of digits the return needs: 6 when the turnover of the year before was above Rs 5 crore, else 4
// (not known: 4, said so)
export function hsnMinDigits(ym) {
  try {
    const fy = GSTF.fyOf(String(ym));
    const v = typeof EINV === "object" && EINV.aato ? num(EINV.aato(fy)) : num((GSTF.aato(fy) || {}).v);
    return { min: v > 5e7 ? 6 : 4, known: v > 0, aato: v };
  } catch (e) { return { min: 4, known: false, aato: 0 }; }
}

// an HSN or SAC code as typed: {ok, code, sac} or {ok: false, why}
export function hsnCheck(typed, min) {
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
  if (c.length < (min || 4)) return { ok: false, why: "Turnover last year was above ₹5 crore, so the return needs at least " + min + " digits." };
  return { ok: true, code: c, sac: false };
}

// the ledgers of an entry's value lines that have no HSN from Tally and none typed here (the sales ledger, or the one
// inside each item): as GSTR's lines read them (Books.linesNow): no tax, TDS, TCS, bank or round-off ledger, not the party
export function hsnLedgers(v, withFix) {
  const pe = new Set(Books.partyEnts(v)), out = [];
  (v.ent || []).forEach((e) => {
    if (pe.has(e) || e.h || out.includes(e.l)) return;
    const k = Books.ledgerOf(e.l).kind;
    if (k && k !== "ineligible") return;
    if (!withFix && Books.hsnFix(v, e.l)) return;
    out.push(e.l);
  });
  return out;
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

// (an entry in a month whose GSTR-1 or 3B is filed: asked, with a reason, GSTLock.gate in src/js/47)
const gate = (ids, what, go) => (typeof GSTLock === "object" ? GSTLock.gate(S.gstReg || "", GSTLock.months(ids), ["r1", "r3b"], what, go) : go());
// the sales of the books with a line of this ledger and no HSN from Tally (what a ledger's code changes, in any month)
const ledgerIds = (l) => ((S.books || {}).vouchers || []).filter((v) => v && Books.isSale(v) && (v.ent || []).some((e) => e.l === l && !e.h)).map((v) => v.id);

export function hsnSaveLedger(l, code, sure) {
  const b = S.books; if (!b || !l || !code) return;
  if (!sure) return gate(ledgerIds(l), "HSN/SAC " + code + " for " + l, () => hsnSaveLedger(l, code, true));
  b.map = Object.assign({}, b.map || {});
  b.map[l] = Object.assign({ n: 0 }, b.map[l] || {}, { hsnFix: { code: String(code), by: who(), at: new Date().toISOString() } });
  b.mapV = (b.mapV || 0) + 1; saveBooks(); render();
}
export function hsnClearLedger(l, sure) {
  const b = S.books; if (!b || !b.map || !b.map[l] || !b.map[l].hsnFix) return;
  if (!sure) return gate(ledgerIds(l), "HSN/SAC cleared for " + l, () => hsnClearLedger(l, true));
  b.map = Object.assign({}, b.map); const m = (b.map[l] = Object.assign({}, b.map[l])); delete m.hsnFix;
  b.mapV = (b.mapV || 0) + 1; saveBooks(); render();
}
export function hsnSaveEntries(ids, code, sure) {
  const b = S.books; if (!b || !ids.length || !code) return;
  if (!sure) return gate(ids, "HSN/SAC " + code, () => hsnSaveEntries(ids, code, true));
  const fx = (b.gstPosFix = Object.assign({}, b.gstPosFix || {})), at = new Date().toISOString(), by = who();
  ids.forEach((id) => { if (id) fx[id] = Object.assign({}, fx[id] || {}, { hsn: { code: String(code), by, at } }); });
  saveBooks(); render();
}
export function hsnClearEntries(ids, sure) {
  const b = S.books; if (!b || !b.gstPosFix) return;
  if (!sure) return gate(ids, "HSN/SAC cleared", () => hsnClearEntries(ids, true));
  const fx = (b.gstPosFix = Object.assign({}, b.gstPosFix));
  ids.forEach((id) => { if (!fx[id] || !fx[id].hsn) return; const o = Object.assign({}, fx[id]); delete o.hsn; if (o.pos || o.b2cs) fx[id] = o; else delete fx[id]; });
  saveBooks(); render();
}

const TALLY_NOT = "FinCom cannot write an HSN to Tally yet: correct it there too when convenient, so the books match.";

// a code box with its check and Apply: one ledger's, or the ticked invoices'
function CodeBox({ min, label, sugg, onApply, data, small }) {
  const [t, setT] = useState("");
  const c = t ? hsnCheck(t, min) : null;
  const apply = () => { if (c && c.ok) { onApply(c.code); setT(""); } };
  return <div className={"hsn-box" + (small ? " sm" : "")} data-hsn-box={data}>
    <label className="hsn-l">{label}
      <input type="text" inputMode="numeric" className="hsn-q" data-hsn-q={data} value={t} placeholder={min > 4 ? "6 or 8 digits, e.g. 851712" : "e.g. 8517 or 998314"} autoComplete="off" maxLength={10}
        aria-invalid={c && !c.ok ? "true" : "false"} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }} /></label>
    <button type="button" className="btn primary" data-hsn-apply={data} disabled={!c || !c.ok} onClick={apply}>Apply</button>
    {sugg && sugg.length > 0 && <span className="hsn-sug" data-hsn-sug={data}>Used on this ledger's other sales:{" "}
      {sugg.slice(0, 3).map(([code, n]) => <button key={code} type="button" className="linkbtn" data-hsn-use={code} title={"In Tally on " + plural(n, "sale")} onClick={() => setT(code)}>{code} <small>({n})</small></button>)}</span>}
    {c && !c.ok && <span className="hsn-bad" role="alert" data-hsn-why="">{c.why}</span>}
    {c && c.ok && <span className="hsn-ok note" data-hsn-okmsg="">{c.sac ? "SAC (services)" : "HSN (goods)"} {c.code}</span>}
  </div>;
}

// the group's body: the ledgers, then the invoices with ticks, a filter and pages
export function HsnFix({ c, ym, docOf, openDoc }) {
  const [tick, setTick] = useState(() => new Set());
  const [q, setQ] = useState(""), [led, setLed] = useState(""), [pg, setPg] = useState(0);
  const b = S.books || {}, byId = new Map();
  (b.vouchers || []).forEach((v) => { if (v && v.id) byId.set(v.id, v); });
  const rows = (c.all || c.rows).map((x) => { const d = docOf(x), v = d.id ? byId.get(d.id) : null; return { x, d, v, leds: v ? hsnLedgers(v) : [] }; });
  // by ledger
  const g = new Map();
  rows.forEach((r) => r.leds.forEach((l) => { const o = g.get(l) || { l, ids: [], amt: 0 }; o.ids.push(r.d.id); o.amt += amountOf(r.d); g.set(l, o); }));
  const groups = Array.from(g.values()).sort((a, z) => z.ids.length - a.ids.length);
  const none = rows.filter((r) => !r.leds.length).length;
  const sug = hsnSuggest(b), md = hsnMinDigits(ym);
  // the invoices, filtered
  const t = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!led || r.leds.includes(led)) && (!t || [r.d.no, r.d.party, r.leds.join(" ")].some((s) => String(s || "").toLowerCase().includes(t))));
  const ids = new Set(rows.map((r) => r.d.id).filter(Boolean));
  const ticked = Array.from(tick).filter((id) => ids.has(id));
  const shownIds = shown.map((r) => r.d.id).filter(Boolean), allOn = shownIds.length > 0 && shownIds.every((id) => tick.has(id));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), p = Math.min(pg, pages - 1), page = shown.slice(p * PAGE, p * PAGE + PAGE);
  const setOne = (id, on) => { const s = new Set(tick); if (on) s.add(id); else s.delete(id); setTick(s); };
  const setAll = (on) => { const s = new Set(tick); shownIds.forEach((id) => { if (on) s.add(id); else s.delete(id); }); setTick(s); };
  return <div className="hsn-fix" data-hsn-fix="" data-hsn-min={md.min}>
    <h4 className="hsn-h">Fix here</h4>
    <p className="note" data-hsn-summary="">{plural(rows.length, "invoice")} {groups.length === 1 ? "use 1 sales ledger" : "use " + groups.length + " sales ledgers"} with no HSN: {groups.length === 1 ? "fill 1 code" : "fill " + groups.length + " codes"} to fix them all.</p>
    {none > 0 && <p className="note" data-hsn-none={none}>{plural(none, "invoice")} with no sales ledger: tick them below and give them a code.</p>}
    <p className="note">Or tick invoices below and give them a code of their own. {md.known ? (md.min > 4 ? "Turnover last year above ₹5 crore: 6 digits at least." : "Turnover last year up to ₹5 crore: 4 digits at least.") : "Turnover last year not known: 4 digits at least."}</p>
    {groups.length > 0 && <div className="bk-tablewrap"><table className="bk-table tg-fit hsn-led" data-hsn-ledgers="">
      <thead><tr><th>Sales ledger</th><th className="n">Invoices</th><th className="n">Amount</th><th>HSN/SAC for all its invoices</th></tr></thead>
      <tbody>{groups.map((o) => <tr key={o.l} data-hsn-ledger={o.l} data-n={o.ids.length}>
        <td>{o.l}</td><td className="n">{o.ids.length.toLocaleString("en-IN")}</td><td className="n">{money(o.amt)}</td>
        <td><CodeBox min={md.min} small data={"led:" + o.l} label={"Code for " + o.l} sugg={sug[o.l]} onApply={(code) => hsnSaveLedger(o.l, code)} /></td></tr>)}</tbody>
    </table></div>}
    <div className="hsn-inv">
      <div className="hsn-filter" data-hsn-filter="">
        <label className="hsn-l">Find<input type="search" className="hsn-q" data-hsn-find="" value={q} placeholder="Number, party or ledger" onChange={(e) => { setQ(e.target.value); setPg(0); }} /></label>
        {groups.length > 1 && <label className="hsn-l">Sales ledger<select className="hsn-q" data-hsn-led-pick="" value={led} onChange={(e) => { setLed(e.target.value); setPg(0); }}>
          <option value="">All</option>{groups.map((o) => <option key={o.l} value={o.l}>{o.l} ({o.ids.length})</option>)}</select></label>}
        <label className="pos-all"><input type="checkbox" data-hsn-all="" checked={allOn} onChange={(e) => setAll(e.target.checked)} /> Select all {plural(shownIds.length, "invoice")}{t || led ? " found" : ""}</label>
      </div>
      {ticked.length > 0 && <CodeBox min={md.min} data="tick" label={"HSN/SAC for " + plural(ticked.length, "ticked invoice")} onApply={(code) => { hsnSaveEntries(ticked, code); setTick(new Set()); }} />}
      <div className="bk-tablewrap"><table className="bk-table tg-fit" data-statement="" data-hsn-rows={shown.length}>
        <thead><tr><th className="dt">Date</th><th>Number</th><th>Party</th><th>Sales ledger</th><th className="n">Amount</th><th>Open</th></tr></thead>
        <tbody>{page.map(({ x, d, leds }, i) => <tr key={d.id || i} data-fix-row="" data-id={d.id || ""}>
          <td className="dt">{d.id ? <label className="pos-tk"><input type="checkbox" data-hsn-tick={d.id} aria-label={"Tick " + (d.no || "the invoice")} checked={tick.has(d.id)} onChange={(e) => setOne(d.id, e.target.checked)} /> {day(d.date) || "—"}</label> : day(d.date) || "—"}</td>
          <td>{d.no || x.no || "—"}</td><td>{d.party || x.party || "—"}</td><td>{leds.join(", ") || "—"}</td>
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

// what was fixed here, for the month: the ledgers' codes (used by its invoices) and the invoices' own, each with Clear
export function HsnFixed({ out }) {
  const b = S.books || {}, m = b.map || {}, fx = b.gstPosFix || {}, byId = new Map();
  if (!Object.keys(m).some((l) => m[l] && m[l].hsnFix) && !Object.keys(fx).some((id) => fx[id] && fx[id].hsn)) return null;
  (b.vouchers || []).forEach((v) => { if (v && v.id) byId.set(v.id, v); });
  const led = {}, own = [];
  out.forEach((r) => {
    const v = r.id && byId.get(r.id); if (!v) return;
    if (fx[r.id] && fx[r.id].hsn && hsnLedgers(v, true).length) own.push(r);
    else hsnLedgers(v, true).forEach((l) => { if (m[l] && m[l].hsnFix) (led[l] = led[l] || []).push(r); });
  });
  const ls = Object.keys(led).sort();
  if (!ls.length && !own.length) return null;
  return <div className="pos-fixed hsn-fixed" data-hsn-fixed={ls.length + own.length}>
    <h4>HSN/SAC set in FinCom</h4>
    <div className="hsn-st"><span className="hsn-tag ok" data-hsn-done="fincom">Fixed for GSTR-1 in FinCom</span> <span className="hsn-tag no" data-hsn-tally="no">Not changed in Tally</span></div>
    <p className="note">{TALLY_NOT}</p>
    <p className="note">If Tally later has an HSN on the entry, Tally's is used.</p>
    <ul>{ls.map((l) => <li key={l} data-hsn-fixed-ledger={l}>Sales ledger <b>{l}</b>: <b>{m[l].hsnFix.code}</b> on {plural(led[l].length, "invoice")} this month{" "}
      <button type="button" className="linkbtn pos-btn" data-hsn-clear-ledger={l} onClick={() => hsnClearLedger(l)}>Clear</button></li>)}
      {own.map((r) => <li key={r.id} data-hsn-fixed-row={r.id}>{day(r.date)} · {r.no || "—"} · {r.party || "—"} · <b>{fx[r.id].hsn.code}</b>{" "}
        <button type="button" className="linkbtn pos-btn" data-hsn-clear={r.id} onClick={() => hsnClearEntries([r.id])}>Clear</button></li>)}</ul>
  </div>;
}
