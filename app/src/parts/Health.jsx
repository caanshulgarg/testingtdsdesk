// A client's health check page (#/c/<client>/health; the approved design Health.dc.html, board 3; next-health). What it
// shows and where each figure comes from: lib/health.js. Opened by itself once the last 7 days of a newly linked company
// are in (AutoLink.jsx, the window event fincom:first-week), and from "See the health check" (the link page, Getting
// started, the client's Overview). Opening it tells time-to-first-value (ttfv.mark('health_opened'), migration 264).
import { useEffect } from "react";
import { healthOf, healthFacts, healthGo } from "../lib/health.js";
import { ttfv } from "../lib/ttfv.js";
import { seenKey } from "../lib/gettingStarted.js";
import { booksSpan } from "../screens/tds/NoTds.jsx";
import PageSkeleton from "./PageSkeleton.jsx";
import "../lib/itcFinal.js";      // ITCF: the 2B lines left over (in the main bundle once GST is opened; here at once)
import "./health.css";

const d8 = (d) => { const s = String(d || ""); return s.length >= 8 ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : ""; };

export default function Health() {
  const co = CO();
  useEffect(() => {
    ttfv.mark("health_opened");
    // (Getting started's step 4 on this computer, before FinCom's cloud says it: migration 266)
    try { if (!localStorage.getItem(seenKey())) localStorage.setItem(seenKey(), new Date().toISOString()); } catch (e) { /* no storage: FinCom's cloud says it (266) */ }
  }, [co.id]);
  // the books in this browser and the latest bank statement, read as the Overview and Bank read them
  const b = S.books && S.books.cid === co.id && !(S.books.loading && !S.books.vouchers) ? S.books : null;
  useEffect(() => {
    if (!b && typeof openBooks === "function") openBooks(co.id);
    if ((!S.bank || S.bank.cid !== co.id) && typeof loadBank === "function") Promise.resolve(loadBank(co.id, true)).then(() => render(), () => render());
  }, [co.id, !!b]);
  if (!b) return <PageSkeleton what={co.name + "’s health check"} />;
  const h = healthOf(healthFacts(co));
  const span = booksSpan(b), fy = typeof fyOf === "function" ? fyOf(null) : "";
  const sub = [co.gstin && "GSTIN " + co.gstin, fy && "FY " + fy, span && "Books read up to " + fmtDate(d8(span.to))].filter(Boolean).join(" · ");
  return <section className="hc" data-health={co.id} aria-labelledby="hc-h">
    <header className="hc-head">
      <div className="hc-head-t">
        <p className="hc-kicker">Health check · from the books FinCom has read and the returns on record</p>
        <h1 id="hc-h">{co.name}</h1>
        {sub && <p className="hc-sub">{sub}</p>}
      </div>
      <span className={"hc-need" + (h.need ? "" : " none")} data-hc-need={h.need}>{h.need ? h.need + (h.need === 1 ? " thing needs you" : " things need you") : "Nothing needs you"}</span>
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
      {!h.rows.length && <p className="hc-empty" data-hc-empty="">Nothing needs you for {co.name} right now.</p>}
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
