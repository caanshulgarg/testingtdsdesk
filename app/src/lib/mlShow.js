// The ML plan's phase 1 (the owner, 19-Dec-2026: "ML in every transaction"): the nightly job's suggestions
// (server/ml-nightly/train.py, migration 249: ml_predictions, ml_client_metrics) shown on a bank or card line that has no
// suggestion of FinCom's own. Loaded with the bank engine (lib/bankCard.js), so it adds nothing to legacy.js or the app's
// first file.
//  - Read once per client and half hour, after the page is drawn (never in the way of opening Bank): the client's latest
//    metrics, then its open lines' suggestions, 1,000 a page. RLS shows a member only their firm's rows; the reads also
//    name the firm and the client.
//  - Shown only where the model has earned it: the client's holdout first guess right >= 80%, or the line >= 98% sure
//    and the client proven at 98% (its >= 98% bucket >= 98% right on 20+ holdout lines, any threshold98 in (0, 1]). A
//    rule, a bill, history or any ledger FinCom already put on the line comes first; a person's choice is never touched.
//  - Filled in only when the client's owner turns it on (co.mlAutofill, off by default): a line >= 98% sure gets the
//    ledger as a suggestion to check (amber), never Ready, never posted by itself (src/js/90-autopost.js stops on it).
//  - Migration 257's shared generic model (ml_shared_predictions): a head learnt from patterns 3+ clients share, mapped by
//    the job to THIS client's own ledger. Shown only where the client's own model shows nothing (no suggestion yet, or
//    below the bar), as "Common pattern: <ledger> · NN%"; never filled in (capped at 97.9%), never over a rule or a person.
//    Before 257 (no table) it is never read again for the page's life.
//  - Why a line shows none (below the bar, a rule first, no suggestion yet, already decided) goes with the line's example
//    (features.ml, lib/learnLoop.js), and is counted here for the Bank settings.
/* global Cloud, CO, B, render, saveBank, exactLedger, vtypeFor, isOwnBank */
const W = window;
const BAR = 0.8, SURE = 0.98, MIN98 = 20, PAGE = 1000, PAGES = 20, FRESH = 30 * 60000;
const D = new Map();   // cid -> {at, busy, m: latest metrics or null, p: Map(item_ref -> {ledger, certainty, top3}), s: Map(item_ref -> {ledger, certainty}) (shared)}
export const WHY = { shown: "shown", shared: "a common pattern", filled: "filled by FinCom", bar: "below the bar", rule: "a rule or history suggested first", none: "no suggestion yet", decided: "already decided" };

const cloudOn = () => typeof Cloud === "object" && Cloud && typeof Cloud.api === "function" && (typeof Cloud.on !== "function" || Cloud.on()) && Cloud.st && Cloud.st.firm;
// the query the page sends (exported: the test checks it names this firm and client)
// (next-fix-load: ml_client_metrics and ml_predictions hold the bank's rows only and have no task column (migration 256
// keeps the other tasks in ml_task_metrics / ml_task_predictions); a task filter here failed every page's first read)
let noShared = false;
const read = (firm, cid, what, off) => Cloud.api(mlQuery(firm, cid, what, off));
export function mlQuery(firm, cid, what, off) {
  const f = "firm_id=eq." + encodeURIComponent(firm) + "&client_id=eq." + encodeURIComponent(cid);
  if (what === "shared") return "ml_shared_predictions?select=item_ref,ledger,certainty&" + f + "&order=item_ref&limit=" + PAGE + "&offset=" + (off || 0);
  return what === "metrics" ? "ml_client_metrics?select=run_id,all_top1,threshold98,coverage98,holdout,at98:model->at98&" + f + "&status=eq.ok&order=run_id.desc&limit=1"
    : "ml_predictions?select=item_ref,ledger,certainty,top3&" + f + "&open_line=is.true&order=item_ref&limit=" + PAGE + "&offset=" + (off || 0);
}
// the client is proven at 98%: its >= 98% bucket (model.at98) was >= 98% right on MIN98+ holdout lines (as train.py cover98's
// k >= 20). Any threshold98 in (0, 1] counts: a bucket that scored exactly 1.0 has threshold98 1.00 (each line still needs
// max(98%, threshold98) to be filled in)
export const proven = (m) => { const t = Number(m && m.threshold98), a = m && m.at98;
  return t > 0 && t <= 1 && !!a && Number(a.accuracy) >= SURE && Number(a.n) >= MIN98; };
const barOk = (m) => !!m && Number(m.all_top1) >= BAR;

export function want(cid) {
  if (!cid || !cloudOn()) return;
  const d = D.get(cid);
  if (d && (d.busy || Date.now() - d.at < FRESH)) return;
  load(cid);
}
async function load(cid) {
  const d = { at: Date.now(), busy: true, m: null, p: new Map(), s: new Map() }, old = D.get(cid);
  if (old) { d.m = old.m; d.p = old.p; d.s = old.s; }
  D.set(cid, d);
  try {
    if (typeof Cloud.afterFirstPaint === "function") await Cloud.afterFirstPaint();
    const firm = Cloud.st.firm, m = ((await read(firm, cid, "metrics")) || [])[0] || null, p = new Map();
    // a client below both bars shows nothing: its suggestions are not read
    if (barOk(m) || proven(m)) {
      for (let i = 0; i < PAGES; i++) {
        // shortcut: 20,000 open lines a client at most; more waits for the next half hour's read (raise PAGES if a client has more)
        const rows = (await read(firm, cid, "lines", i * PAGE)) || [];
        rows.forEach((x) => { if (x && x.item_ref && x.ledger) p.set(String(x.item_ref), { ledger: x.ledger, certainty: Number(x.certainty) || 0, top3: Array.isArray(x.top3) ? x.top3 : [] }); });
        if (rows.length < PAGE) break;
      }
    }
    d.m = m; d.p = p;
    // the shared model's (migration 257): read for every client, new ones first among them; its own failure stops nothing
    if (!noShared) {
      const s = new Map();
      try {
        for (let i = 0; i < PAGES; i++) {
          const rows = (await Cloud.api(mlQuery(firm, cid, "shared", i * PAGE))) || [];
          rows.forEach((x) => { if (x && x.item_ref && x.ledger) s.set(String(x.item_ref), { ledger: x.ledger, certainty: Math.min(Number(x.certainty) || 0, 0.979) }); });
          if (rows.length < PAGE) break;
        }
        d.s = s;
      } catch (e) { if (/ml_shared_predictions|does not exist|not find/i.test(String((e && e.message) || e))) noShared = true; }
    }
  } catch (e) { d.at = Date.now() - FRESH + 5 * 60000; /* asked again in 5 minutes */ }
  d.busy = false;
  const b = typeof B === "function" ? B() : null;
  if (b && b.cid === cid) { fillAll(b); try { render(); } catch (e) { /* drawn with the next change */ } }
}

// a line's model suggestion and why it is or is not shown: {why, show: {ledger, p, alts: [{ledger, p}]} | null}
export function mlFor(r, b) {
  b = b || (typeof B === "function" ? B() : null);
  const o = ownFor(r, b);
  if (o.why !== "none" && o.why !== "bar") return o;
  // the client's own model shows nothing here: the shared model's, mapped to this client's own ledger, if any
  const d = b && D.get(b.cid), x = d && d.s && d.s.get(String(r.fp || r.id)), l = x && exactLedger(x.ledger);
  if (!l || (typeof isOwnBank === "function" && isOwnBank(r, l))) return o;
  return { why: "shared", show: { ledger: l, p: x.certainty, alts: [], shared: true } };
}
// hist: a ledger that came only from a history guess (fillable's) does not stop the model's
function ownFor(r, b, hist) {
  if (!r || !b) return { why: "none", show: null };
  if (!["attention", "suggested", "ready"].includes(r.state) || r.userSet) return { why: "decided", show: null };
  const d = D.get(b.cid), x = d && d.p.get(String(r.fp || r.id));
  if (r.source === "model") return { why: "filled", show: x ? { ledger: r.ledger, p: x.certainty, alts: [] } : null };
  if (r.ledger && !hist) return { why: "rule", show: null };
  if (!d || !d.m) return { why: "none", show: null };
  if (!barOk(d.m) && !proven(d.m)) return { why: "bar", show: null };
  const l = x && exactLedger(x.ledger);
  if (!l || (typeof isOwnBank === "function" && isOwnBank(r, l))) return { why: "none", show: null };
  if (!barOk(d.m) && !(x.certainty >= SURE && proven(d.m))) return { why: "bar", show: null };
  const alts = x.top3.map((y) => ({ ledger: y && exactLedger(y.ledger), p: Number(y && y.p) || 0 })).filter((y) => y.ledger && y.ledger !== l).slice(0, 2);
  return { why: "shown", show: { ledger: l, p: x.certainty, alts } };
}
// a line whose ledger is only a history guess, not yet Ready (the owner, 30-Dec-2026: the model, proven sure, replaces it)
const histGuess = (r) => r.state === "suggested" && r.source === "history" && !!r.ledger && !r.billId && !(r.salesIds || []).length && !(r.splits || []).length;
// may this line be filled in by itself (the owner's setting on, the line >= 98% sure and the client earned it): empty, or
// a history guess the model's pick differs from
function fillable(r, b) {
  const co = typeof CO === "function" ? CO(b.cid) : null, d = D.get(b.cid), hist = histGuess(r);
  if (!co || !co.mlAutofill || !(hist || (r.state === "attention" && !r.ledger)) || r.userSet || !d || !proven(d.m)) return null;
  const s = ownFor(r, b, hist).show;   // the shared model's is never filled in
  return s && s.p >= Math.max(SURE, Number(d.m.threshold98) || 0) && s.ledger !== r.ledger ? s : null;
}
// the history guess a fill replaced, put back by unfillAll
const was = (r) => ({ ledger: r.ledger, source: r.source, level: r.level, srcLabel: r.srcLabel, why: r.why, state: r.state, vtype: r.vtype });
function fill(r, s) {
  if (r.ledger) r.mlWas = was(r); else delete r.mlWas;
  Object.assign(r, { ledger: s.ledger, source: "model", level: "suggest", srcLabel: "Filled by FinCom, check", why: "Learned from your books · " + pct(s.p) + " sure", state: "suggested", userSet: false });
  try { r.vtype = vtypeFor(r, s.ledger); } catch (e) { /* the type stays */ }
}
export function fillAll(b) {
  let n = 0;
  (b.rows || []).forEach((r) => { const s = fillable(r, b); if (s) { fill(r, s); n++; } });
  if (n) try { saveBank({ rows: true }); } catch (e) { /* saved with the next change */ }
  return n;
}
// the owner turned the fill-in off: the lines it filled that no person has confirmed go back to no ledger
export function unfillAll(b) {
  let n = 0;
  (b.rows || []).forEach((r) => { if (r.source === "model" && !r.userSet && r.state === "suggested") {
    Object.assign(r, r.mlWas || { ledger: "", source: "", level: "none", srcLabel: "", why: "", state: "attention" }); delete r.mlWas; n++; } });
  if (n) try { saveBank({ rows: true }); } catch (e) { /* saved with the next change */ }
  return n;
}
// the hints MlHint drew (screens/Bank.jsx): an example names the model's suggestion only where a person could see it
const DRAWN = new WeakSet();
export const mlSeen = (r) => { if (r) DRAWN.add(r); };
export const pct = (p) => Math.round((Number(p) || 0) * 100) + "%";
// the open lines of the statement, by why the model's suggestion is or is not shown
export function mlStats(b) {
  b = b || (typeof B === "function" ? B() : null);
  const out = { shown: 0, shared: 0, filled: 0, bar: 0, rule: 0, none: 0, decided: 0 };
  ((b && b.rows) || []).forEach((r) => { out[mlFor(r, b).why]++; });
  return out;
}
export function mlClient(cid) { const d = D.get(cid); return d ? { m: d.m, n: d.p.size, busy: d.busy } : null; }
// (tests) forget what was read
export function mlForget() { D.clear(); noShared = false; }

// a line suggested again (src/js/22 suggestAll) that has nothing else: filled again where the owner turned it on
function wrapSuggest() {
  const f = W.suggestRow;
  if (typeof f !== "function" || f.__mlShow) return;
  const g = function (row) {
    const s = f.apply(this, arguments), b = typeof B === "function" ? B() : null;
    if (!s || !b) return s;
    // nothing else, or a history guess only (src/js/22 makes it "suggested"; an "auto" one is Ready and left alone)
    const h = s.source === "history" && s.level === "suggest";
    if (s.level !== "none" && !h) return s;
    const x = fillable(Object.assign({}, row, h ? { state: "suggested", ledger: s.ledger, source: "history", userSet: false, billId: null, salesIds: null, splits: [] }
      : { state: "attention", ledger: "", source: "", userSet: false }), b);
    if (row && x && h) {
      row.mlWas = { ledger: s.ledger, source: s.source, level: s.level, srcLabel: s.label || "", why: s.why, state: "suggested", vtype: row.vtype };
      try { row.mlWas.vtype = vtypeFor(row, s.ledger); } catch (e) { /* the type stays */ }
    } else if (row) delete row.mlWas;
    return x ? { ledger: x.ledger, level: "suggest", why: "Learned from your books · " + pct(x.p) + " sure", label: "Filled by FinCom, check", source: "model" } : s;
  };
  g.__mlShow = true; Object.keys(f).forEach((k) => { g[k] = f[k]; });
  W.suggestRow = g;
}
wrapSuggest();
W.__mlShow = { mlSeen, drawn: (r) => DRAWN.has(r), mlFor, mlStats, want, fillAll, unfillAll, mlClient, mlForget, mlQuery };
