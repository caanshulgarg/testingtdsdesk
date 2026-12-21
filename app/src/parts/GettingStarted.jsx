// Getting started on a new firm's home (Today; the approved design Main.dc.html, board 1; next-health). The four steps and
// what ticks each: lib/gettingStarted.js. The step to do now is marked, with its one button: Fill in firm details
// (Settings › Firm details), Download bridge (the Tally page, where the download is), Choose company (#/link), See health
// check (the client's health check). Gone once all four are done; the owner may hide it. "Invite staff" is Settings ›
// People. (FinCom has no demo client, so the design's "Open demo client" is left out.)
// alt: what the page shows when the checklist does not (the first home's welcome).
import { useEffect, useState } from "react";
import { startOf, startFacts, askMine } from "../lib/gettingStarted.js";
import { tallyDevs, unlinkedOpen } from "../lib/tallyState.js";
import { hadTally } from "../lib/firmNeeds.js";
import { ttfv } from "../lib/ttfv.js";
import "./health.css";

const GO = {
  firm: () => goSettings("firm"),
  bridge: () => { S.tallyFocus = ""; navHome("tally"); },
  linked: () => navHome("link"),
  health: (cid) => import("../lib/health.js").then((m) => (cid ? m.goHealth(cid) : navHome("clients"))),
};
const Tick = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;

export default function GettingStarted({ alt = null }) {
  const [, kick] = useState(0);
  const mine = askMine(() => kick((n) => n + 1));
  const f = startFacts(mine, { answering: tallyDevs().some(hadTally), open: unlinkedOpen().length });
  // time to first value (migration 264): the firm's details are in
  useEffect(() => { if (f.firm.done) ttfv.mark("firm_set_up"); }, [f.firm.done]);
  const s = startOf(f);
  if (!s.show) return alt;
  const owner = !!(S.account && S.account.me && S.account.me.role === "owner");
  const name = String((S.firm || {}).firmName || "").trim();
  return <section className="gs" data-getting-started={s.n} aria-labelledby="gs-h">
    <header className="gs-head">
      <div>{name && <p className="note" style={{ margin: "0 0 4px" }}>Welcome, {name}</p>}
        <h2 id="gs-h">Your first client’s books in about 10 minutes</h2>
        <p>Four steps. Each one ticks itself as soon as it’s done.</p></div>
      {owner && <button type="button" className="linkbtn" data-gs-hide="" onClick={() => { S.firm.startHide = true; Store.saveFirm(); render(); }}>Hide this</button>}
    </header>
    <section className="gs-card" aria-label="Progress">
      <div className="gs-prog"><b data-gs-n="">{s.n} of 4 done</b></div>
      <div className="gs-bar" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={s.n}><i style={{ width: s.n * 25 + "%" }} /></div>
    </section>
    <ol className="gs-steps" aria-label="Steps">
      {s.steps.map((x, i) => <li key={x.id} className={"gs-step" + (x.done ? " done" : x.now ? " now" : "")} data-gs-step={x.id} data-gs-state={x.done ? "done" : x.now ? "now" : "later"} aria-current={x.now ? "step" : undefined}>
        <span className="gs-n" aria-hidden="true">{x.done ? <Tick /> : i + 1}</span>
        <div className="gs-t"><b>{x.t}</b>{x.sub && <span>{x.sub}</span>}</div>
        {x.done ? <span className="gs-when" data-gs-when="">{x.when}</span>
          : x.btn ? <button type="button" className="btn primary gs-go" data-gs-go={x.id} onClick={() => GO[x.id](f.cid)}>{x.btn}</button>
          : <span className="gs-when">{x.after}</span>}
      </li>)}
    </ol>
    {owner && <section className="gs-more" aria-label="Help">
      <div className="gs-card"><b>Bring your team</b><span>Invite staff by email; they join your firm and see the same clients.</span>
        <button type="button" className="linkbtn" data-gs-invite="" style={{ alignSelf: "flex-start", minHeight: 44 }} onClick={() => goSettings("account")}>Invite staff</button></div>
    </section>}
  </section>;
}
