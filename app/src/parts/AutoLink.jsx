// "We found these companies open in Tally" (the owner's plan "A new CA firm sees value in 10 minutes", step 2; the approved
// design Link.dc.html, board 2; next-autolink). The companies open in this login's own Tally that no client has (the Tally
// offer's own list: companyRows + ownOpen), each with its GSTIN and what the computer's beat says it holds, and whether it
// matches a FinCom client (twinOf: the same GSTIN or name) or becomes a new one. One press "Use <company>" links it through
// the Tally page's own link (linkTo / addAsClient: tally_company_link, its guards, then the ledgers' first sync). A company
// that looks like another one in Tally, or one a person unlinked (askFirst), is chosen on the Tally page, never in one press.
// After the press: FinCom's cloud reads the ledger list, then the last 7 days, then the year while Tally is idle (migration
// 265); the line says it ("Last 7 days done · year 38%") and lib/firstWeek.js says the moment the 7 days are in.
// "Company not listed?": the existing words for opening the company in TallyPrime, and Check again.
import { useState, useEffect } from "react";
import { companyRows, twinOf, askFirst, alikeOf, holdsWords, addAsClient, linkTo } from "./TallyCompanies.jsx";
import { tallyDevs, pcOf, mayLink, coKey } from "../lib/tallyState.js";
import { ownOpen, checkAll, lookOnce, NO_CO, NO_CO_HELP } from "../lib/tallySimple.js";
import { bookSum, pctOf, useLive } from "./TallyFetch.jsx";
import { askWeek, weekOf, weekWords } from "../lib/firstWeek.js";
import "./autoLink.css";
import { connectOn } from "../lib/connectStatus.js";   // tally-connect W3: FinCom's cloud connects clients itself; only the Tally page says so

// next-health (step 3): the moment the last 7 days are in, the client's health check: opened by itself while the person is
// on the link page (#/link), else offered in a message ("See the health check"); either way the reading line keeps the button
const seeHealth = (cid) => import("../lib/health.js").then((m) => m.goHealth(cid));
if (typeof window === "object" && !window.__fcHealthOn) {
  window.__fcHealthOn = true;
  window.addEventListener("fincom:first-week", (e) => {
    const cid = e && e.detail && e.detail.client, co = cid && typeof S === "object" && S.companies ? S.companies[cid] : null;
    if (!co || connectOn()) return;
    if (S.view === "home" && S.homeTab === "link") seeHealth(cid);
    else if (typeof toast === "function") toast("The last 7 days of " + co.name + " are in.", { actions: [{ label: "See the health check", run: () => seeHealth(cid) }] });
  });
}

const shown = (n) => String(n || "").replace(/\s+/g, " ").trim();
// the companies to offer (the same rule as the Tally offer: open in this login's own Tally, no client)
export function openToLink() {
  if (typeof TCloud !== "object" || !TCloud.on()) return [];
  const own = ownOpen();
  return companyRows().filter((r) => r.open && !r.client && !own.theirs(r) && !own.elsewhere(r) && (!connectOn() || !!twinOf(r)));
}
const after = () => { if (typeof TLight === "object") { TLight.st.at = 0; Promise.resolve(TLight.refresh()).then(() => render(), () => render()); } else render(); };

// how a company may be used here: match (one press links to that client), alike (a client of a similar name only:
// chosen on the Tally page, never a second client made in one press), ask (askFirst: chosen on the Tally page), or new
export function howOf(r) {
  const match = twinOf(r), alike = match ? null : alikeOf(r)[0] || null;
  return { match, alike, ask: askFirst(r, null, (match || alike || {}).name) };
}
// (tally-connect W3: with FinCom's cloud connecting by itself, a company that is no FinCom client is never offered here:
// only in the Tally page's manual connect)
const free = (h) => !h.ask && !h.alike && (!!h.match || !connectOn());
function Choice({ r, on, pick }) {
  const { match, alike, ask } = howOf(r), meta = [r.gstin && "GSTIN " + r.gstin, holdsWords(r.company)].filter(Boolean).join(" · ");
  return <label className={"alk-co" + (on ? " on" : "")} data-alk-co={r.company}>
    <input type="radio" name="alk-co" checked={on} disabled={ask || !!alike} onChange={() => pick(r.company)} />
    <span className="alk-co-t">
      <b>{shown(r.company)}</b>
      {meta && <span className="alk-meta">{meta}</span>}
      {ask ? <span className="alk-ask" data-alk-ask="">Looks like another company in Tally: choose it on the Tally page</span>
        : alike ? <span className="alk-ask" data-alk-alike={alike.id}>{"Looks like client “" + alike.name + "”: choose it on the Tally page"}</span>
        : match ? <span className="alk-match" data-alk-match={match.id}>{"Matches client “" + match.name + "” in FinCom"}</span>
          : <span className="alk-new" data-alk-new="">New client: FinCom creates it for you</span>}
    </span>
  </label>;
}

// the line after the press: the ledger list, the last 7 days, then the year (FinCom's cloud's own counts)
export function ReadLine({ cid, company }) {
  const p = bookSum(cid), book = (p && p.book) || "";
  const w = weekOf(cid), over = !!(w && w.done && w.book === book);
  // (read again every 10 s until the 7 days are in, then no more: the year's % comes with the summary)
  useLive(!!cid, cid + book + over, { sum: 15000, run: over ? undefined : () => askWeek(cid, book, 10000, render) });
  if (book && !over) askWeek(cid, book, 10000, render);
  const { words, pct } = weekWords(w && w.book === book ? w : null, pctOf(p));
  return <section className="alk-read" aria-label="Reading progress" data-alk-read={w && w.done ? "week" : "reading"}>
    <div className="alk-read-h"><b>{"Reading " + shown(company)}</b><span data-alk-words="">{words}</span></div>
    <div className="alk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><i style={{ width: Math.round(pct) + "%" }} /></div>
    <span className="alk-note">{w && w.done ? "The last 7 days are in. The rest of the year reads while Tally is idle." : "The last 7 days come first: about a minute. You can carry on working."}</span>
    {w && w.done && <div className="alk-acts"><button type="button" className="btn primary" data-alk-health={cid} onClick={() => seeHealth(cid)}>See the health check</button></div>}
  </section>;
}

export default function AutoLink({ force = false }) {
  const [pick, setPick] = useState(""), [busy, setBusy] = useState(false), [help, setHelp] = useState(false), [err, setErr] = useState("");
  const done = S.autoLink && S.companies && S.companies[S.autoLink.cid] ? S.autoLink : null;
  // which companies are this login's own Tally's: the look of this computer, as the Tally page asks it (once a tab)
  useEffect(() => { lookOnce(); }, []);
  if (!mayLink()) return null;
  const list = openToLink();
  if (!done && !list.length && !force) return null;
  const chosen = list.find((r) => r.company === pick && free(howOf(r))) || list.find((r) => free(howOf(r))) || null;
  const use = async () => {
    if (!chosen || busy) return;
    setErr("");
    // (asked again at the press: the rows may have changed since they were drawn)
    const h = howOf(chosen);
    if (!free(h)) { setErr(shown(chosen.company) + " looks like another company or client: choose it on the Tally page."); return; }
    setBusy(true);
    let cid = "", why = "", res;
    try { res = h.match ? await linkTo(chosen, h.match) : await addAsClient(chosen); cid = h.match ? (res ? h.match.id : "") : res; }
    catch (e) { why = String((e && e.message) || e); }
    setBusy(false);
    if (res === null && !why) return;     // the person said no to the question: nothing to say
    // the link checked in the companies FinCom's cloud keeps (addAsClient keeps a client made even when its link failed)
    try { if (typeof TLight === "object") { TLight.st.at = 0; await TLight.refresh(); } } catch (e) { /* the rows as they are */ }
    const linked = !!cid && companyRows({ hidden: true }).some((r) => coKey(r.company) === coKey(chosen.company) && String(r.client) === String(cid));
    if (linked && S.companies[cid]) { S.autoLink = { cid, company: chosen.company, at: Date.now() }; toast(shown(chosen.company) + " is linked. FinCom is reading it now."); }
    else if (cid && S.companies[cid]) setErr(S.companies[cid].name + " is in FinCom, but not linked to " + shown(chosen.company) + " yet. Link it from its row on the Tally page.");
    // (the link's own failure words are kept on the company's row: S.tcoErr, as the Tally page says them)
    else setErr("Could not link " + shown(chosen.company) + (why || (S.tcoErr || {})[coKey(chosen.company)] ? ": " + (why || S.tcoErr[coKey(chosen.company)]) : "") + ". Try again, or link it from its row on the Tally page.");
    after();
  };
  const d = tallyDevs()[0];
  return <section className="alk" data-autolink="" aria-labelledby="alk-h">
    <header className="alk-head">
      <h2 id="alk-h">{done ? "Your Tally company is linked" : list.length ? "We found these companies open in Tally" : "Open your company in Tally"}</h2>
      {!done && list.length > 0 && <p>{"On " + (d ? pcOf(d) : "the Tally computer") + ". Pick the one to start with; you can add the others any time."}</p>}
    </header>
    {!done && list.length > 0 && <fieldset className="alk-list"><legend className="alk-sr">Tally company</legend>
      {list.map((r) => <Choice key={r.company} r={r} on={!!chosen && chosen.company === r.company} pick={setPick} />)}</fieldset>}
    {!done && !list.length && <p className="note" data-alk-none="">{NO_CO}</p>}
    {!done && <section className="alk-next" aria-label="What happens next"><b>What happens when you press Use it</b>
      <ol><li>FinCom reads the ledger list and the last 7 days first: about 1 minute.</li>
        <li>The rest of the year reads in the background while Tally is idle. You can carry on working.</li></ol>
      <span className="alk-note">Nothing in Tally is changed. FinCom only reads.</span></section>}
    {!done && <div className="alk-acts">
      {chosen && <button className="btn primary alk-use" data-alk-use={chosen.company} disabled={busy} onClick={use}>{busy ? "Linking…" : "Use " + shown(chosen.company)}</button>}
      <button className="btn alk-help-btn" data-alk-help="" aria-expanded={help} onClick={() => setHelp(!help)}>Company not listed?</button></div>}
    {err && <p className="bk-alert bad" data-alk-err="">{err}</p>}
    {!done && help && <div className="alk-help" data-alk-help-open=""><p>{NO_CO}</p><p>{NO_CO_HELP}</p>
      <button className="btn small" data-alk-check="" onClick={() => checkAll()}>Check again</button></div>}
    {done && <ReadLine cid={done.cid} company={done.company} />}
  </section>;
}
