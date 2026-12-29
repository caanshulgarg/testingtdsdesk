// GST › What to fix › bulk fix (next-bulkfix-1229; the owner, 29-Dec-2026: "why can't I put multi select here ... one by
// one will take time", then on the design: "it should work even without sending to tally and our ml system should study
// this and don't show this type of mistake again").
// The group "Tax type does not match the place of supply" (GSTR-1): every invoice with a tick box, filter chips, Select
// all, a sticky "Fix selected (N)" bar; one choice for the ambiguous ones (no GSTIN: the tax or the place of supply?) with
// a per-row override; a preview of every change (before -> after, totals unchanged, what cannot be fixed and why); then the
// results, each row Fixed / Failed with the reason / Waiting, Undo per row and Undo all, and the list checked again.
// Fixed in FinCom (the default): b.gstPosFix[id] (one of BOOKS_KEYS, so synced; counted by gst_calc_version, so the cloud's
// 3B is worked out again): tax {to, was, alt, by, at, eid} (gst3b.js GSTR.taxFix: the return takes CGST + SGST as IGST
// of the same total, or the other way), or a place of supply set over Tally's {pos, over} (GSTR.posOfSale). Tally is not
// changed; each such invoice says so. "Also in Tally" (off by default) only for the place of supply, by the approved
// FinComFixVoucher (bridge /fix): no new kind of Tally request. Never a filed month, an e-invoice or a late credit note
// (lib/gstFixLearn.js classify). Each fix is one labelled example (ml_examples, task gst_fix); a party fixed before gets
// "Same fix as last time" ticked for its new invoices, and FinCom applies it by itself only at 98% and with the owner's
// switch for GST on (co.gstAutofix, off by default), saying so, with Undo; an automatic fix undone is never
// made by itself again on that entry (noAuto).
import { useEffect, useMemo, useState } from "react";
import { Panel } from "../../parts/DetailDrawer.jsx";
import { classify, taxText, taxAfter, learnt, learntChoice, autoOk, example, eid, stateOfGstin } from "../../lib/gstFixLearn.js";
import "./bulkfix.css";

export const TAX_BAD = "Tax type that does not match the place of supply";
const LATE_CN = /^Credit notes issued after 30 November/;
const money = (v) => "₹" + INR.format(r2(v || 0));
const day = (d) => (d ? fmtDate(tallyDate(d)) : "");
const stName = (c) => (c ? (GST_STATES[c] || c) + " (" + c + ")" : "—");
const plural = (k, w) => k + " " + w + (k === 1 ? "" : "s");
const CHIPS = [["all", "All"], ["tax", "Tax ledgers wrong"], ["pos", "Place of supply wrong"], ["choice", "Needs your choice"], ["manual", "Cannot fix here"]];
const chipOf = (c) => (c.cls === "auto" ? c.kind : c.cls);
const tried = new Set();   // invoices FinCom tried to fix by itself this session (once each)

// the rows of the group, each with what FinCom can do (classify) and what was learnt for its party
function useRows(c, ym, reg, late) {
  const b = S.books || {};
  return useMemo(() => {
    const byId = new Map((b.vouchers || []).map((v) => [v.id, v])), fixes = b.gstPosFix || {}, mem = new Map();
    const filed = typeof GSTLock === "object" && (GSTLock.filed(reg, ym, "r1") || GSTLock.filed(reg, ym, "r3b"));
    const rows = (c.all || c.rows).filter((r) => r && r.id).map((r) => {
      const v = byId.get(r.id), gstin = r.gstin || String((b.gstins || {})[r.party] || "");
      const k = classify(r, { own: reg || GSTR.regOf(v || { ent: [] }), filed, irn: v && v.irn, late: late.has(r.id), gstin, tally: GSTR.posCode(r.posTally) });
      if (!mem.has(r.party)) mem.set(r.party, learnt(fixes, byId, r.party));
      const L = mem.get(r.party), same = k.cls !== "manual" ? learntChoice(L, k) : null;
      return { r, v, k, gs: stateOfGstin(gstin), L, same };
    });
    return { rows, byId };
  }, [c.n, c.what, b.vouchers, b.gstPosFix, b.gstins, ym, reg, late.size]); // eslint-disable-line react-hooks/exhaustive-deps
}

// what one row's fix does: {kind: "tax", to} | {kind: "pos", pos, over}, from the auto rule or the choice made
function actOf(x, pick, pos) {
  if (x.k.cls === "auto") return x.k.kind === "tax" ? { kind: "tax", to: x.k.to } : { kind: "pos", pos: x.k.pos, over: x.k.over };
  if (pick === "tax") return { kind: "tax", to: x.k.taxTo };
  if (pick === "pos") { const p = x.k.posTo || pos; return /^\d{2}$/.test(p || "") ? { kind: "pos", pos: p, over: x.k.over } : null; }
  return null;
}
const tallyTax = (r) => (r.taxTally ? { igst: r.taxTally.IGST, cgst: r.taxTally.CGST, sgst: r.taxTally.SGST } : { igst: r.igst, cgst: r.cgst, sgst: r.sgst });
function change(x, a) {
  const r = x.r, t = tallyTax(r);
  if (!a) return x.k.cls === "manual" ? [null, x.k.why] : [taxText(t, r.rate) + " · state " + stName(r.posCode), null];
  return a.kind === "tax" ? [taxText(t, r.rate), taxText(taxAfter(t, a.to, r.parts), r.rate)] : ["Place of supply " + stName(a.over || r.posCode), "Place of supply " + stName(a.pos)];
}
const Change = ({ x, a }) => { const [bf, af] = change(x, a); return af == null || !bf ? <span className="bf-ch">{bf || af}</span>
  : <span className="bf-chg"><span className="bf-before">{bf}</span><span className="bf-arrow" aria-label="becomes">→</span><span className="bf-after">{af}</span></span>; };
const TAG = { auto: ["auto", "Fix automatically"], choice: ["ask", "Needs your choice"], manual: ["man", "Cannot fix here"] };
const Tag = ({ x }) => <>{x.same ? <span className="bf-tag ok" data-bf-same="" title={"FinCom learnt this from the fixes made before for this party (" + Math.round(x.L.p * 100) + "% sure)"}>Same fix as last time</span> : <span className={"bf-tag " + TAG[x.k.cls][0]}>{TAG[x.k.cls][1]}</span>}</>;

// ---- writing the fixes (FinCom's own correction, synced with the books) and taking them back
const who = () => (typeof Cloud === "object" && Cloud.st && Cloud.st.email) || "";
const send = (list) => { if (list.length && typeof window.mlRecord === "function") window.mlRecord(list); };
// a fix or an undo in a month whose GSTR-1 or 3B is filed: asked, with the reason, as PosPick does (GSTLock.gate, src/js/47)
const gate = (ids, what, go) => (typeof GSTLock === "object" ? GSTLock.gate(S.gstReg || "", GSTLock.months(ids), ["r1", "r3b"], what, go) : go());
// the keys of a place of supply set on an entry (by "Set place of supply" or a bulk fix): kept as prev under a bulk fix
// made over it, and put back by its Undo
const POS_KEYS = ["pos", "over", "by", "at", "eid", "auto", "prev"];
const keep = (o) => o.pos || o.b2cs || o.hsn || o.tax || o.noAuto;
// done(results) once made; FinCom's own (auto) never asks: a filed month's rows are manual (useRows), never auto
export function applyFixes(items, auto, done) {
  const run = () => { const res = applyNow(items, auto); if (done) done(res); return res; };
  return auto ? run() : gate(items.map((p) => p.x.r.id), "tax type or place of supply fixed in FinCom", run);
}
function applyNow(items, auto) {
  const b = S.books; if (!b || !items.length) return [];
  const fx = (b.gstPosFix = Object.assign({}, b.gstPosFix || {})), at = new Date().toISOString(), by = auto ? "FinCom (learnt)" : who(), out = [], ex = [];
  items.forEach(({ x, a, suggested }) => {
    const r = x.r;
    if (!x.v) { out.push({ id: r.id, no: r.no, party: r.party, status: "failed", why: "No longer in the books: read the books again." }); return; }
    const e = eid(r.id), cur = Object.assign({}, fx[r.id] || {}), t = tallyTax(r);
    // the entry as it was fixed (gst3b.js GSTR.taxFix uses the fix only while it is still so)
    const gstin = String(x.v.gstin || (b.gstins || {})[x.v.party] || "").toUpperCase();
    if (a.kind === "tax") cur.tax = Object.assign({ to: a.to, was: [r2(t.igst), r2(t.cgst), r2(t.sgst)], alt: x.v.alt || "", pos: x.v.pos || "", gstin, by, at, eid: e }, auto ? { auto: true } : {});
    else {
      const prev = cur.pos ? Object.fromEntries(POS_KEYS.filter((k) => cur[k] != null).map((k) => [k, cur[k]])) : null;
      POS_KEYS.forEach((k) => delete cur[k]);
      Object.assign(cur, { pos: a.pos, over: a.over || "", by, at, eid: e }, auto ? { auto: true } : {}, prev ? { prev } : {});
    }
    fx[r.id] = cur;
    const label = a.kind === "tax" ? "tax:" + a.to : "pos:" + a.pos;
    out.push({ id: r.id, no: r.no, party: r.party, kind: a.kind, now: change(x, a)[1], status: "fixed", eid: e, auto: !!auto, tallyOk: a.kind === "pos" && x.v.src === "bridge" && !!x.v.alt });
    ex.push(example({ eid: e, cid: b.cid, id: r.id, event: !suggested || suggested === label ? "confirm" : "correct", label, suggested, by: x.same ? "history" : "rule", p: x.same ? x.L.p : null,
      human: !auto, party: r.party, gs: x.gs, own: GSTR.regOf(x.v), tally: GSTR.posCode(r.posTally), charged: r.igst ? "igst" : "cs", amt: r.total }));
  });
  saveBooks(); render(); send(ex);
  return out;
}
// done() once taken back. A place of supply fixed over an earlier one gets the earlier one back (prev). FinCom's own fix
// undone: the entry is marked noAuto (never fixed by itself again; gstFixLearn.js autoOk) and the undo is an example too
export function undoFixes(rows, done) {
  const b = S.books; if (!b || !b.gstPosFix || !rows.length) return;
  gate(rows.map((x) => x.id), "a GST fix undone", () => {
    const fx = (b.gstPosFix = Object.assign({}, b.gstPosFix)), ex = [];
    rows.forEach((x) => {
      const cur = Object.assign({}, fx[x.id] || {}), was = x.kind === "tax" ? cur.tax : cur.over != null ? cur : null;
      if (!was || (x.eid && was.eid !== x.eid)) return;   // changed since by another fix: that one stays
      if (x.kind === "tax") delete cur.tax;
      else { const p = cur.prev; POS_KEYS.forEach((k) => delete cur[k]); if (p) Object.assign(cur, p); }
      if (x.auto) cur.noAuto = true;
      if (keep(cur)) fx[x.id] = cur; else delete fx[x.id];
      if (x.eid) ex.push(example({ eid: eid(x.id), cid: b.cid, id: x.id, event: "undo", undoes: x.eid, label: x.kind === "tax" ? "tax:" + was.to : "pos:" + was.pos, suggested: x.auto ? (x.kind === "tax" ? "tax:" + was.to : "pos:" + was.pos) : "", by: x.auto ? "history" : "rule", party: x.party }));
    });
    saveBooks(); render(); send(ex);
    if (done) done();
  });
}

// "Also in Tally": the place of supply by the approved FinComFixVoucher (bridge /fix), one entry at a time; FinCom's own fix
// stays whatever Tally answers
async function alsoInTally(res, onStep) {
  const co = CO(); let tname = "", lg = { guid: "" };
  try { tname = await ensureTallyCompany(co); lg = tname ? await linkGuid(co, tname) : { why: "No Tally company is linked to this client." }; } catch (e) { lg = { why: String((e && e.message) || e) }; }
  for (const x of res) {
    if (!x.tallyOk) continue;
    const v = (S.books.vouchers || []).find((q) => q.id === x.id), fx = (S.books.gstPosFix || {})[x.id] || {};
    if (!lg.guid || !v) { x.tally = { status: "wait", why: (lg && lg.why) || "Tally is not open." }; onStep(); continue; }
    try {
      const j = await Bridge.call("/fix", { target: "voucher", company: tname, companyGuid: lg.guid, guid: v.id, alterId: String(v.alt), vchType: v.type, vchDate: v.date, fields: { pos: fx.pos } }, 60000);
      x.tally = j && j.ok ? { status: "fixed", why: "Tally saved it; read back and checked" } : { status: j && j.held ? "wait" : "failed", why: plainMsg((j && (j.message || j.error)) || "Tally did not answer.") };
    } catch (e) { x.tally = { status: "wait", why: Bridge.say(e, "Tally is not reachable now: " + plainMsg(String((e && e.message) || e))) }; }
    onStep();
  }
}

// ---- the group
export function TaxFix({ c, ym, reg, late, openDoc }) {
  const { rows } = useRows(c, ym, reg, late);
  // a party fixed before: its new invoices with the same mistake come ticked, "Same fix as last time"
  const [chip, setChip] = useState("all"), [q, setQ] = useState(""), [tk, setTk] = useState(() => Object.fromEntries(rows.filter((x) => x.same).map((x) => [x.r.id, true]))), [step, setStep] = useState("");
  const [pick, setPick] = useState("tax"), [pos, setPos] = useState(""), [per, setPer] = useState({}), [seen, setSeen] = useState(false), [inTally, setInTally] = useState(false);
  const count = (k) => rows.filter((x) => k === "all" || chipOf(x.k) === k).length;
  const t = q.trim().toLowerCase();
  const shown = rows.filter((x) => (chip === "all" || chipOf(x.k) === chip) && (!t || (x.r.party + " " + x.r.no + " " + (x.r.gstin || "")).toLowerCase().includes(t)));
  const can = shown.filter((x) => x.k.cls !== "manual"), sel = rows.filter((x) => tk[x.r.id] && x.k.cls !== "manual");
  const allOn = can.length > 0 && can.every((x) => tk[x.r.id]);
  const set = (ids, on) => setTk((o) => { const n = Object.assign({}, o); ids.forEach((id) => { if (on) n[id] = true; else delete n[id]; }); return n; });
  const nAuto = sel.filter((x) => x.k.cls === "auto").length, nAsk = sel.length - nAuto;
  // a choice row: the learnt pick first ("Same fix as last time"), else the choice above
  const pickOf = (x) => per[x.r.id] || (x.same ? x.same.pick : "") || pick, posOf = (x) => (x.same && x.same.pos) || pos;
  const plan = sel.map((x) => ({ x, a: actOf(x, pickOf(x), posOf(x)), suggested: x.same ? (x.same.pick === "tax" ? "tax:" + x.k.taxTo : "pos:" + (x.k.posTo || x.same.pos)) : x.k.cls === "auto" ? (x.k.kind === "tax" ? "tax:" + x.k.to : "pos:" + x.k.pos) : "" }));
  const go = plan.filter((p) => p.a), left = plan.filter((p) => !p.a), tallyN = go.filter((p) => p.a.kind === "pos" && p.x.v && p.x.v.src === "bridge" && p.x.v.alt).length;
  const close = () => { setStep(""); setSeen(false); };
  const fix = () => applyFixes(go, false, (res) => {
    const before = rows.length;
    left.forEach((p) => res.push({ id: p.x.r.id, no: p.x.r.no, party: p.x.r.party, status: "left", why: p.x.k.posTo === "" && pickOf(p.x) === "pos" ? "No state picked: left in the list." : "Left for you to check in Tally: still in the list." }));
    S.gstBulk = { ym, reg, before, rows: res, at: Date.now() };
    setTk({}); close(); render();
    if (inTally && tallyN) { res.forEach((x) => { if (x.tallyOk) x.tally = { status: "wait", why: "Waiting for Tally" }; }); render(); alsoInTally(res, () => render()); }
  });
  // FinCom by itself: a party fixed alike 98%+ of the time, the owner's switch on, never a manual row; once per session
  useEffect(() => {
    const co = typeof CO === "function" ? CO() : null;
    const todo = rows.filter((x) => x.k.cls !== "manual" && !tried.has(x.r.id) && autoOk(co, x.L, x.k, (S.books.gstPosFix || {})[x.r.id])).map((x) => ({ x, a: actOf(x, x.same.pick, x.same.pos) })).filter((p) => p.a);
    if (!todo.length) return;
    todo.forEach((p) => tried.add(p.x.r.id));
    const res = applyFixes(todo, true);
    S.gstBulk = { ym, reg, before: rows.length, rows: res, at: Date.now(), auto: true }; render();
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const tick = (x) => x.k.cls === "manual" ? <input type="checkbox" disabled aria-label={"Cannot fix " + (x.r.no || "the invoice") + " here"} />
    : <input type="checkbox" data-bf-tick={x.r.id} aria-label={"Tick " + (x.r.no || "the invoice")} checked={!!tk[x.r.id]} onChange={(e) => set([x.r.id], e.target.checked)} />;
  return <div className="bf" data-bf="tax">
    <p className="note" data-bf-intro="">{plural(rows.length, "invoice")}: <b>{count("tax") + count("pos")} can be fixed automatically</b> (the buyer's GSTIN tells the state), {count("choice")} need one choice from you, {count("manual")} stay manual. Fixed in FinCom: the return is right; Tally is not changed unless you ask.</p>
    <div className="gf-chips" role="group" aria-label="Show">
      {CHIPS.map(([k, l]) => (k === "all" || count(k)) ? <button key={k} type="button" className={"gf-chip" + (chip === k ? " on" : "") + (k === "choice" ? " warn" : "")} data-bf-chip={k} aria-pressed={chip === k} onClick={() => setChip(k)}>{l} <b>{count(k)}</b></button> : null)}
      <label className="bf-q">Search <input type="search" className="bf-sel" data-bf-q="" value={q} placeholder="party, number…" onChange={(e) => setQ(e.target.value)} /></label>
    </div>
    <div className="bf-bar" data-bf-bar="" data-bf-n={sel.length}>
      <label><input type="checkbox" data-bf-all="" checked={allOn} disabled={!can.length} onChange={(e) => set(can.map((x) => x.r.id), e.target.checked)} /> Select all {can.length} in this list</label>
      <span className="note" data-bf-count="">{sel.length} selected · {nAuto} can be fixed automatically · {nAsk} {nAsk === 1 ? "needs" : "need"} your choice</span>
      <span className="sp" />
      {sel.length > 0 && <button type="button" className="linkbtn" data-bf-clear="" onClick={() => setTk({})}>Clear</button>}
      <button type="button" className="btn primary" data-bf-fix="" disabled={!sel.length} onClick={() => setStep(nAsk ? "choice" : "preview")}>Fix selected ({sel.length})</button>
    </div>
    <div className="bk-tablewrap bf-t"><table className="bk-table tg-fit" data-statement="">
      <thead><tr><th className="bf-c"><input type="checkbox" aria-label="Select all in this list" checked={allOn} disabled={!can.length} onChange={(e) => set(can.map((x) => x.r.id), e.target.checked)} /></th>
        <th className="dt">Date</th><th>Number</th><th>Party · state</th><th className="n">Taxable</th><th>What FinCom will change</th><th>Fix</th><th></th></tr></thead>
      <tbody>{shown.map((x) => <tr key={x.r.id} className={tk[x.r.id] ? "sel" : ""} data-bf-row={x.r.id} data-bf-cls={chipOf(x.k)}>
        <td className="bf-c">{tick(x)}</td><td className="dt">{day(x.r.date)}</td><td className="no">{x.r.no || "—"}</td>
        <td>{x.r.party || "—"}<small className="nr">{x.gs ? "GSTIN " + (x.r.gstin || (S.books.gstins || {})[x.r.party]) + " · " + stName(x.gs) : "no GSTIN · " + stName(x.r.posCode)}</small></td>
        <td className="n">{money(x.r.taxable)}</td><td><Change x={x} a={x.k.cls === "auto" ? actOf(x) : x.same ? actOf(x, x.same.pick, x.same.pos) : null} /></td>
        <td><Tag x={x} /></td><td><button type="button" className="linkbtn" data-fix-open="" onClick={() => openDoc(x.r)}>Open</button></td></tr>)}</tbody>
    </table></div>
    <div className="bf-cards">{shown.map((x) => <label key={x.r.id} className={"bf-card" + (tk[x.r.id] ? " sel" : "")} data-bf-card={x.r.id}>{tick(x)}
      <span className="m"><span className="r1"><span>{x.r.party || "—"}</span><span>{money(x.r.taxable)}</span></span>
        <span className="r2">{x.r.no || "—"} · {day(x.r.date)} · {stName(x.gs || x.r.posCode)}</span>
        <span className="r3"><Change x={x} a={x.k.cls === "auto" ? actOf(x) : x.same ? actOf(x, x.same.pick, x.same.pos) : null} /></span>
        <span className="r3"><Tag x={x} /></span></span></label>)}</div>

    <Panel open={step === "choice"} onClose={close} wide title={plural(nAsk, "invoice") + ": FinCom cannot tell which is wrong"} description="No GSTIN on these, so the buyer's state is only what Tally's place of supply says, and the tax does not fit it." attrs={{ "data-bf-sheet": "choice" }}>
      <div className="bf-x" data-bf-choice="">
        <h4>For all {nAsk} selected, what is wrong?</h4>
        {[["tax", "The tax is wrong", "keep the place of supply, change the tax", "CGST + SGST → IGST of the same total for another state; IGST → CGST + SGST (half each) for the client's own state. Invoice totals unchanged."],
          ["pos", "The place of supply is wrong", "keep the tax, change the state", "CGST + SGST charged → the place of supply becomes the client's own state. IGST charged → you pick the state."],
          ["leave", "Leave these", "I will check them in Tally", "They stay in the list."]].map(([k, h, s, d]) => <label key={k} className={"bf-opt" + (pick === k ? " on" : "")}>
          <input type="radio" name="bf-pick" data-bf-pick={k} checked={pick === k} onChange={() => setPick(k)} /><span><b>{h}</b> — {s}<small>{d}</small></span></label>)}
        {sel.some((x) => x.k.cls === "choice" && !x.k.posTo && !(x.same && x.same.pos) && pickOf(x) === "pos") && <label className="bf-st">State for the IGST ones <select className="bf-sel" data-bf-state="" value={pos} onChange={(e) => setPos(e.target.value)}>
          <option value="">Pick a state…</option>{Object.keys(GST_STATES).filter((k) => /^\d{2}$/.test(k) && k !== "96" && k !== "99" && k !== reg).sort().map((k) => <option key={k} value={k}>{GST_STATES[k]} ({k})</option>)}</select></label>}
        <div className="bk-tablewrap"><table className="bk-table tg-fit"><thead><tr><th>Invoice</th><th>Party</th><th>Tally place of supply</th><th>Tax charged</th><th className="n">Total</th><th>Different for this one?</th></tr></thead>
          <tbody>{sel.filter((x) => x.k.cls === "choice").map((x) => <tr key={x.r.id} data-bf-ask={x.r.id}><td className="no">{x.r.no}</td><td>{x.r.party}<small className="nr">no GSTIN</small></td><td>{stName(GSTR.posCode(x.r.posTally) || x.r.posCode)}</td>
            <td>{taxText(tallyTax(x.r), x.r.rate)}</td><td className="n">{money(x.r.total)}</td>
            <td><select className="bf-sel" data-bf-per={x.r.id} aria-label={"Choice for " + x.r.no} value={per[x.r.id] || ""} onChange={(e) => setPer(Object.assign({}, per, { [x.r.id]: e.target.value }))}>
              <option value="">{x.same ? "Same fix as last time" : "As chosen above"}</option><option value="tax">The tax is wrong</option><option value="pos">The place of supply is wrong</option><option value="leave">Leave it</option></select></td></tr>)}</tbody></table></div>
        <div className="bf-foot"><span className="note">Applied to {nAsk} · next you see the before → after of each</span><span className="sp" />
          <button type="button" className="btn" onClick={close}>Back</button><button type="button" className="btn primary" data-bf-apply="" onClick={() => setStep("preview")}>Apply to {nAsk} selected</button></div>
      </div>
    </Panel>

    <Panel open={step === "preview"} onClose={close} wide title={"Fix " + plural(go.length, "invoice") + " in FinCom — check first"} description={"Tax type does not match the place of supply · " + GSTR.label(ym)} attrs={{ "data-bf-sheet": "preview" }}>
      <div className="bf-x" data-bf-preview="">
        <div className="bf-sum"><div className="g"><b data-bf-will="">{go.length}</b>will be fixed in FinCom's return</div><div className="y"><b>{left.length}</b>left for you (still in the list)</div>
          <div className="r"><b>{rows.filter((x) => x.k.cls === "manual").length}</b>cannot be fixed here (listed with the reason)</div><div><b>{money(go.reduce((a, p) => a + num(p.x.r.total), 0))}</b>invoice totals: no change</div></div>
        <p className="note bf-howline">Kept in FinCom and used in the return; Tally unchanged · checked again if Tally changes · Undo any time</p>
        <div className="bf-box how"><h4>What FinCom does</h4><ul>
          <li>Keeps each fix with the client's books and uses it in GSTR-1 and GSTR-3B. <b>Tally is not changed</b>; each fixed invoice says "Tally still shows the old tax — fixed in FinCom's return".</li>
          <li>Only the tax head (or the place of supply) changes: party, items, amounts and the invoice total stay the same.</li>
          <li>If the entry is changed in Tally later, FinCom checks it again and never applies this fix to the changed entry.</li>
          <li>Filed months, e-invoices (IRN) and late credit notes are never changed here. <b>Undo</b> puts any of these back, one by one or all at once.</li>
          <li>FinCom learns from these fixes for this client only: the party's next invoice with the same mistake gets "Same fix as last time".</li></ul></div>
        <div className="bf-cards">{go.map((p) => <div key={p.x.r.id} className="bf-card" data-bf-plan-card={p.x.r.id}><span className="m"><span className="r1"><span>{p.x.r.party}</span><span>{money(p.x.r.total)}</span></span>
          <span className="r2">{p.x.r.no} · {day(p.x.r.date)} · {stName(p.x.gs || p.x.r.posCode)} · total unchanged</span><span className="r3"><Change x={p.x} a={p.a} /></span></span></div>)}</div>
        <div className="bk-tablewrap bf-t"><table className="bk-table tg-fit" data-bf-plan=""><thead><tr><th>Invoice</th><th>Party · state</th><th>Before → after</th><th className="n">Invoice total</th><th>What changes</th></tr></thead>
          <tbody>{go.map((p) => <tr key={p.x.r.id} data-bf-plan-row={p.x.r.id}><td className="no">{p.x.r.no}<small className="nr">{day(p.x.r.date)}</small></td><td>{p.x.r.party}<small className="nr">{stName(p.x.gs || p.x.r.posCode)}</small></td>
            <td><Change x={p.x} a={p.a} /></td><td className="n">{money(p.x.r.total)}<small className="nr">unchanged</small></td>
            <td className="bf-ch">{p.a.kind === "tax" ? "The return takes " + (p.a.to === "igst" ? "one IGST line, same amount" : "CGST + SGST, half each") + "; Tally unchanged" : "The return's place of supply; Tally unchanged"}</td></tr>)}</tbody></table></div>
        {left.length > 0 && <p className="note" data-bf-left="">{plural(left.length, "invoice")} left as you chose (or with no state picked): they stay in the list.</p>}
        {tallyN > 0 && <label className="chk bf-also" data-bf-also=""><input type="checkbox" checked={inTally} onChange={(e) => setInTally(e.target.checked)} /> Also change the place of supply in Tally for {plural(tallyN, "entry")} (the approved change: only the place of supply; FinCom reads each entry first and skips one changed since)</label>}
        <div className="bf-foot"><label className="chk"><input type="checkbox" data-bf-seen="" checked={seen} onChange={(e) => setSeen(e.target.checked)} /> I have checked these {go.length} changes</label><span className="sp" />
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn primary" data-bf-go="" disabled={!seen || !go.length} onClick={fix}>Fix {go.length} in FinCom</button></div>
      </div>
    </Panel>
  </div>;
}

// ---- the results: every row with a status, Undo, the check run again (the list's count now)
const ST = { fixed: ["ok", "✓ Fixed"], failed: ["bad", "✕ Failed"], wait: ["wait", "⏳ Waiting for Tally"], left: ["man", "Left in the list"] };
export function BulkResults({ ym, reg, nowN }) {
  const g = S.gstBulk, [only, setOnly] = useState(false);
  if (!g || g.ym !== ym || g.reg !== reg) return null;
  const rows = g.rows, fixed = rows.filter((x) => x.status === "fixed" && !x.undone), failed = rows.filter((x) => x.status === "failed" || (x.tally && x.tally.status === "failed"));
  const waiting = rows.filter((x) => x.tally && x.tally.status === "wait"), shown = only ? failed : rows;
  const undo = (list) => undoFixes(list, () => { list.forEach((x) => { x.undone = true; }); render(); });
  return <div className="bf-res" data-bf-results="" data-bf-fixed={fixed.length}>
    <div className="bf-banner" role="status"><b>✓ {plural(fixed.length, "invoice")} {g.auto ? "fixed by FinCom from what you did before" : "fixed in FinCom"}.</b>
      <span>The check ran again: Tax type does not match the place of supply <b>{g.before} → {nowN}</b>. Tally still shows the old tax on these; the return uses FinCom's fix.</span><span className="sp" />
      {fixed.length > 0 && <button type="button" className="btn" data-bf-undo-all="" onClick={() => undo(fixed)}>Undo all {fixed.length}</button>}
      <button type="button" className="linkbtn" data-bf-done="" onClick={() => { S.gstBulk = null; render(); }}>Close</button></div>
    <div className="bf-sum"><div className="g"><b>{fixed.length}</b>Fixed</div><div className="r"><b>{failed.length}</b>Failed — reason given</div><div className="i"><b>{waiting.length}</b>Waiting for Tally</div>
      <div><b data-bf-noreason="">{rows.filter((x) => !ST[x.status]).length}</b>Left without a reason</div></div>
    <div className="bk-tablewrap"><table className="bk-table tg-fit"><thead><tr><th>Invoice</th><th>Party</th><th>Now (in the return)</th><th>Result</th><th>Why</th><th></th></tr></thead>
      <tbody>{shown.map((x) => { const [c, l] = x.undone ? ["man", "Undone"] : ST[x.status]; return <tr key={x.id} data-bf-res={x.id} data-bf-st={x.undone ? "undone" : x.status}>
        <td className="no">{x.no}</td><td>{x.party}</td><td>{x.now || "—"}</td><td><span className={"bf-tag " + c}>{l}</span>{x.tally && <><br /><span className={"bf-tag " + ST[x.tally.status][0]} data-bf-tally={x.tally.status}>Tally: {ST[x.tally.status][1]}</span></>}</td>
        <td className="bf-ch">{x.status === "fixed" ? (x.auto ? "Same fix as before for this party (98%+ sure; the owner's switch is on): please check" : "Kept in FinCom and used in the return; Tally unchanged") : x.why}{x.tally ? " · Tally: " + x.tally.why : ""}</td>
        <td>{x.status === "fixed" && !x.undone && <button type="button" className="linkbtn" data-bf-undo={x.id} onClick={() => undo([x])}>Undo</button>}</td></tr>; })}</tbody></table></div>
    <p className="note">Showing {shown.length} of {rows.length}{failed.length > 0 && <> · <button type="button" className="linkbtn" onClick={() => setOnly(!only)}>{only ? "Show all" : "Only failed (" + failed.length + ")"}</button></>}</p>
  </div>;
}

// the invoices whose tax FinCom fixed and Tally still holds (and the ones changed in Tally since a fix): the honest note,
// Undo, and the way to the entry
export function TaxFixed({ out, openDoc }) {
  const fixed = out.filter((r) => r.taxFixed), stale = out.filter((r) => r.taxStale);
  if (!fixed.length && !stale.length) return null;
  const fx = (S.books || {}).gstPosFix || {};
  return <div className="pos-fixed" data-tax-fixed={fixed.length}>
    {fixed.length > 0 && <><h4>Tax type fixed in FinCom ({fixed.length})</h4>
      <p className="note">Tally still shows the old tax — fixed in FinCom's return. Correct the GST ledgers in Tally when convenient; once Tally's tax changes, FinCom uses Tally's and checks it again.</p>
      <ul>{fixed.map((r) => { const t = { igst: r.taxTally.IGST, cgst: r.taxTally.CGST, sgst: r.taxTally.SGST }; return <li key={r.id} data-tax-fixed-row={r.id}>{r.no || "—"} · {r.party || "—"} · Tally: <span className="bf-before">{taxText(t, r.rate)}</span> · return: <b>{taxText(r, r.rate)}</b>{fx[r.id] && fx[r.id].tax && fx[r.id].tax.auto ? <small className="nr"> by FinCom (learnt)</small> : null}{" "}
        <button type="button" className="linkbtn" data-tax-undo={r.id} onClick={() => undoFixes([{ id: r.id, kind: "tax", party: r.party, eid: (fx[r.id].tax || {}).eid, auto: !!(fx[r.id].tax || {}).auto }])}>Undo</button>
        {" · "}<button type="button" className="linkbtn" onClick={() => openDoc(r)}>Open the entry</button></li>; })}</ul></>}
    {stale.length > 0 && <p className="note" data-tax-stale={stale.length}>Changed in Tally since FinCom's fix, so the fix is not used and the entry is checked again: {stale.map((r) => r.no || r.party).join(", ")}.</p>}
  </div>;
}

export const lateSet = (list) => new Set([].concat(...list.filter((c) => LATE_CN.test(c.what)).map((c) => (c.all || c.rows).map((x) => (x.doc || x).id))).filter(Boolean));
