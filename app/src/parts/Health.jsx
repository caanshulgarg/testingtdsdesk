// A client's health check page (#/c/<client>/health; the approved design Health.dc.html, board 3; next-health). What it
// shows and where each figure comes from: lib/health.js. Opened by itself once the last 7 days of a newly linked company
// are in (AutoLink.jsx, the window event fincom:first-week), and from "See the health check" (the link page, Getting
// started, the client's Overview). Opening it tells time-to-first-value (ttfv.mark('health_opened'), migration 264).
// The figures are worked out once for each version of the books, behind the page in steps with one memo for the whole run
// (lib/behind.jsx, as MIS and the Audit run): "Counting…" meanwhile; a failure says so, with Try again.
import { useEffect } from "react";
import { healthOf, healthSteps, healthSig, bankFact, healthGo, healthBank, coverOf, coverWords } from "../lib/health.js";
import { behind } from "../lib/behind.jsx";
import { ttfv } from "../lib/ttfv.js";
import { seenKey } from "../lib/gettingStarted.js";
import { bookSum, pctOf } from "./TallyFetch.jsx";
import PageSkeleton from "./PageSkeleton.jsx";
import "../lib/itcFinal.js";      // ITCF: the 2B lines left over (in the main bundle once GST is opened; here at once)
import "./health.css";

// the first and last entry read (kept for the entries' list as it is: a list read again or added to is counted again)
const SPAN = new WeakMap();
function spanOf(b) {
  const v = b.vouchers || [], c = SPAN.get(v);
  if (c && c.n === v.length) return c;
  let from = "", to = "";
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (!x || x.opt || x.cancel) continue; const d = String(x.date || "").replace(/-/g, "").slice(0, 8); if (d.length !== 8) continue; if (!from || d < from) from = d; if (!to || d > to) to = d; }
  const r = { n: v.length, from, to }; SPAN.set(v, r); return r;
}
const d8 = (d) => String(d || "").replace(/-/g, "").slice(0, 8);
export function coverHere(co, b) {
  const sp = spanOf(b), today = typeof Audit === "object" ? Audit.today() : "";
  const bk = typeof TCloud === "object" && TCloud.on() && TCloud.has && TCloud.has(co.id) ? TCloud.book(co.id) : null;
  let pct = null; try { const p = bk ? bookSum(co.id) : null; pct = p ? pctOf(p) : null; } catch (e) { pct = null; }
  return coverOf({ from: sp.from, to: sp.to, fyStart: today ? Audit.fyStart(today) : "", bookFrom: d8(bk && bk.from) || d8((b.meta || {}).from), pct });
}

const TRY = { n: 0 };      // Try again after a failure: a new run (the failure is kept for its version otherwise)
const WAIT = { gst: { wait: true }, itc: { wait: true }, tds: { wait: true }, suspense: { wait: true } };

export default function Health() {
  const co = CO();
  useEffect(() => {
    ttfv.mark("health_opened");
    // (Getting started's step 4 on this computer, before FinCom's cloud says it: migration 266)
    try { if (!localStorage.getItem(seenKey())) localStorage.setItem(seenKey(), new Date().toISOString()); } catch (e) { /* no storage: FinCom's cloud says it (266) */ }
  }, [co.id]);
  // the books in this browser and the latest bank statement, read as the Overview and Bank read them
  const sb = S.books && S.books.cid === co.id ? S.books : null, b = sb && !(sb.loading && !sb.vouchers) ? sb : null;
  useEffect(() => { if (!sb && typeof openBooks === "function") openBooks(co.id); }, [co.id, !!sb]);
  useEffect(() => { healthBank(co.id); });      // (once a client; again after a posting that held it back)
  if (sb && sb.openFailed && !b) return <section className="hc" data-health={co.id}>
    <p className="bk-alert bad" role="alert" data-hc-failed="">{"The books of " + co.name + " could not be opened on this page: " + sb.openFailed + ". "}
      <button type="button" className="linkbtn" data-hc-retry="" onClick={() => { S.books = null; openBooks(co.id); }}>Try again</button></p></section>;
  if (!b) return <PageSkeleton what={co.name + "’s health check"} />;
  const cover = coverHere(co, b);
  let facts = null, err = "";
  try { const r = behind("health", () => healthSig(co, b, cover).concat(TRY.n), () => healthSteps(co, b, cover)); facts = r.v || null; }
  catch (e) { err = String((e && e.message) || e); }
  if (err) return <section className="hc" data-health={co.id}>
    <p className="bk-alert bad" role="alert" data-hc-failed="">{"The health check of " + co.name + " could not be worked out just now. "}
      <button type="button" className="linkbtn" data-hc-retry="" onClick={() => { TRY.n++; render(); }}>Try again</button></p></section>;
  const h = healthOf(Object.assign({}, facts || WAIT, { bank: bankFact(co) }));
  const fy = typeof fyOf === "function" ? fyOf(null) : "";
  const sub = [co.gstin && "GSTIN " + co.gstin, fy && "FY " + fy, cover.from && "Books from " + coverWords(cover) + (cover.old ? " (before this year)" : cover.partial ? " (the year is still being read)" : "")].filter(Boolean).join(" · ");
  return <section className="hc" data-health={co.id} data-hc-partial={cover.partial ? "1" : "0"} aria-labelledby="hc-h">
    <header className="hc-head">
      <div className="hc-head-t">
        <p className="hc-kicker">Health check · from the books FinCom has read and the returns on record</p>
        <h1 id="hc-h">{co.name}</h1>
        {sub && <p className="hc-sub" data-hc-sub="">{sub}</p>}
      </div>
      <span className={"hc-need" + (h.need || h.counting ? "" : " none")} data-hc-need={h.counting ? "" : h.need}>{h.counting ? "Checking…" : h.need ? h.need + (h.need === 1 ? " thing needs you" : " things need you") : "Nothing needs you"}</span>
    </header>
    <section className="hc-tiles" aria-label="Summary">
      {h.tiles.map((t) => <div key={t.k} className={"hc-tile" + (t.unchecked ? " unchecked" : "")} data-hc-tile={t.k}>
        <span className="hc-tile-l">{t.label}</span>
        <b>{t.wait ? <i className="fig-wait" aria-label="being counted" /> : t.n}</b>
        {t.sub && <span className="hc-tile-s">{t.sub}</span>}
      </div>)}
    </section>
    <section className="hc-list" aria-labelledby="hc-need-h">
      <h2 id="hc-need-h">What needs you, most urgent first</h2>
      {!h.rows.length && <p className="hc-empty" data-hc-empty="">{h.counting ? "Checking " + co.name + "’s books…" : "Nothing needs you for " + co.name + " right now."}</p>}
      {h.rows.map((r) => <div key={r.id} className="hc-row" data-hc-row={r.id}>
        <span className={"hc-pill " + r.tone}>{r.pill}</span>
        <div className="hc-row-t"><b>{r.title}</b><span>{r.sub}</span></div>
        {r.btn && <button type="button" className={"btn hc-go" + (r.primary ? " primary" : "")} data-hc-go={r.id} onClick={() => healthGo(r.go)}>{r.btn}</button>}
      </div>)}
    </section>
    {h.good.length > 0 && <section className="hc-good" aria-labelledby="hc-good-h" data-hc-good="">
      <h2 id="hc-good-h">All good</h2>
      <ul>{h.good.map((w) => <li key={w}>{w}</li>)}</ul>
    </section>}
  </section>;
}
