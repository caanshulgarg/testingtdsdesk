// UX wave 2 (the owner: "it should work like SaaS that nobody needs training for"): the ONE Tally page's top, in the new look
// (newlook/Tally.jsx). Before this, a first-time user met eight Tally surfaces and, on the Tally page, about 1,900 px of
// two step lists (Connect Tally's six steps, then Connect this computer's own three), with Download FinCom Bridge an
// outlined button among others. Now:
//   - no bridge of this person's connected: ONE card, "Connect Tally in 3 steps": 1. Download FinCom Bridge (the page's
//     one primary button), 2. Run it, 3. Open Tally. Each ticks by itself from the detection the page already has (the
//     look on 127.0.0.1 and its pairing: parts/TallyFirstLink.jsx's watcher; this login's own bridge and Tally:
//     lib/connectSteps.js, lib/ownBridge.js). The step not done says its one fix in plain words (the steps' own words);
//     a bridge found that asks for its code shows the code box right in step 2. Nothing else above the fold;
//   - connected: the companies seen in Tally, each with a tick box, then "Add N as clients" (the same Add as client as
//     everywhere: TallyCompanies addAsClient, a twin client linked rather than made twice), then one books line a client
//     ("Reading from Tally…", "Up to date · till 10 Dec").
// Everything that was on the page stays under "Advanced (for support)" (newlook/Tally.jsx): nothing new is asked of the
// bridge, of Tally or of FinCom's cloud.
import { useEffect, useState } from "react";
import "./tallyOne.css";
import { FL, useWatch, CodeBox } from "./TallyFirstLink.jsx";
import { connectSteps } from "../lib/connectSteps.js";
import { HERE, askAllow, LOCALB, bridgesOf, fresh } from "../lib/ownBridge.js";
import { lookOnce, checkAll, rowsFor, YES, NO } from "../lib/tallySimple.js";
import { companyRows, addAsClient } from "./TallyCompanies.jsx";
import { setupOf } from "../screens/Tally.jsx";

const TICK = <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const shown = (n) => String(n || "").replace(/\s+/g, " ").trim();
// the Download pressed in this browser (step 1's tick until the bridge itself is found): a per-browser hint only
const DLK = "fincom:ux2:dlAt";
const dlAt = () => { try { return Number(localStorage.getItem(DLK)) || 0; } catch (e) { return 0; } };
const dlMark = () => { try { localStorage.setItem(DLK, String(Date.now())); } catch (e) { /* the tick waits for the bridge */ } HERE.askAt = Date.now(); setTimeout(() => { if (typeof render === "function") render(); }, 0); };
const cloudOn = () => typeof TCloud === "object" && TCloud.on && TCloud.on();

// where this person stands: {steps: [download, run, open] done, now (0..2, the step to do), say (its fix), act, connected}
export function oneState(latest) {
  let cs; try { cs = connectSteps({ latest: latest || "" }); } catch (e) { cs = { mode: "error", steps: [], now: null }; }
  const st = cs.steps || [], f = FL.st;
  const found = ["code", "pairing", "linking"].includes(f) || (typeof Bridge === "object" && Bridge.on && Bridge.on());
  const run = !!(st[0] && st[0].done) || found, tally = !!(st[1] && st[1].done && st[2] && st[2].done);
  // a computer with no bridge of its own (a laptop) while a bridge of the firm is heard now: connected (the companies come
  // from FinCom's cloud); never while this computer is the one being set up
  let office = false; try { office = cs.mode === "laptop" && bridgesOf().some((b) => fresh(b.at)); } catch (e) { office = false; }
  const connected = (run && tally && !!(st[0] && st[0].done)) || office;
  const dl = run || dlAt() > 0;
  const done = [dl, run, run && tally];
  const now = done.indexOf(false);
  // the step to do: its one fix, in the steps' own words (lib/connectSteps.js), when they say more than the title
  const n = cs.now ? cs.now.n : 0, k = n === 1 ? 1 : n === 2 || n === 3 ? 2 : -1;
  const say = cs.now && k === now && cs.now.say && cs.now.hook !== "checking" && cs.now.hook !== "first" ? cs.now.say : "";
  return { cs, done, now: now < 0 ? 3 : now, say, act: cs.now && k === now ? cs.now.act : null, hook: cs.now ? cs.now.hook || "" : "", connected, laptop: cs.mode === "laptop", f };
}

function Step({ n, title, done, now, children }) {
  return <li className={"t1-step" + (done ? " done" : now ? " now" : "")} data-t1-step={n} data-t1-done={done ? "" : undefined} aria-current={now ? "step" : undefined}>
    <span className="t1-mark" aria-hidden="true">{done ? TICK : n}</span>
    <div className="t1-body"><b className="t1-title">{title}</b>{children}</div></li>;
}

// Check again: the page's own (lib/tallySimple.js checkAll: this computer looked at again, the bridge and FinCom's cloud read
// again), and what it found beside the button
function useCheck() {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState("");
  const go = () => {
    if (busy) return;
    setBusy(true); setSaid(""); HERE.askAt = Date.now(); FL.watchAt = Date.now();
    const again = () => { try { if (typeof TWake === "object" && TWake.send) TWake.send({ kind: "wake", what: "active" }); } catch (e) { /* */ } return cloudOn() ? TCloud.refreshPane() : null; };
    checkAll(again).then((w) => setSaid(String(w || "Checked.")), () => setSaid("Could not check just now. Try again in a minute.")).finally(() => { setBusy(false); if (typeof render === "function") render(); });
  };
  return { busy, said, go };
}

export function ConnectCard({ m }) {
  const set = setupOf(m), x = oneState(set ? set.version : ""), ck = useCheck();
  // the look on this computer for the bridge and its pairing (only /ping on 127.0.0.1; nothing secret is sent), while
  // step 1 of the six (this login's bridge) is the one to do, as Connect this computer looked before; never once found
  const n1 = !!x.cs.now && x.cs.now.n === 1 && !["blocked", "ask", "refused", "nobeat"].includes(x.cs.now.hook || "");
  // (as Connect this computer had it: no look once a bridge of the firm was heard this week and this browser's answers)
  let installed = false; try { installed = cloudOn() && TCloud.bridgesHeard().some((r) => r.go && !r.old && r.at && Date.now() - Date.parse(r.at) < 7 * 864e5); } catch (e) { installed = false; }
  const linked = installed && typeof Bridge === "object" && Bridge.on && Bridge.on();
  useWatch(linked || !(n1 || ["code", "pairing", "linking", "error"].includes(FL.st)));
  useEffect(() => { lookOnce(); }, []);
  const dl = set ? <a className="btn primary t1-dl" data-t1-download="" data-bridge-download="" href={set.href} download={set.file} onClick={dlMark}>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>Download FinCom Bridge</a>
    : <span className="note" data-t1-dl-wait="">{m === undefined ? "Getting the download ready…" : "The FinCom Bridge download is not on this site yet. Ask FinCom support."}</span>;
  const fix = (i) => x.now === i && x.say ? <p className="t1-fix" data-t1-fix={x.hook || ""} role="status">{x.say}</p> : null;
  const allow = x.act && x.act.kind === "allow" ? <button type="button" className="btn" data-t1-allow="" disabled={!!LOCALB.busy} onClick={() => { askAllow(); if (typeof render === "function") render(); }}>{LOCALB.busy ? "Asking…" : "Allow"}</button> : null;
  const f = x.f, waiting = f === "waiting" || f === "lna" || f === "blocked" || f === "other" || f === "old" || f === "stopped";
  return <section className="nl-card t1" aria-label="Connect Tally in 3 steps" data-t1="" data-t1-now={x.now}>
    <h2 className="t1-h">Connect Tally in 3 steps</h2>
    <p className="note t1-lead">{x.laptop ? "Do these on the computer where TallyPrime runs (open FinCom there). Each step ticks by itself." : "On the computer where TallyPrime runs. Each step ticks by itself."}</p>
    <ol className="t1-steps">
      <Step n={1} title="Download FinCom Bridge" done={x.done[0]} now={x.now === 0}>
        <div className="t1-row">{dl}</div>
        <span className="note">For Windows. It installs just for you: no administrator needed.</span>
      </Step>
      <Step n={2} title="Run it" done={x.done[1]} now={x.now === 1}>
        <span className="note">Open the downloaded file and press Next until Finish. Windows says “Windows protected your PC”? Press More info, then Run anyway.</span>
        {fix(1)}
        {(f === "code" || f === "pairing") && <div className="t1-code" data-t1-code=""><p className="note">Found FinCom Bridge. Right-click the FinCom icon near the clock › Connect FinCom on this computer…, and type the 6 digits it shows:</p><CodeBox /></div>}
        {f === "linking" && <p className="t1-fix ok" data-t1-linking="" role="status">Found FinCom Bridge. Connecting it to your firm…</p>}
        {f === "error" && <p className="t1-fix" data-t1-link-err="" role="status">{"Found FinCom Bridge, but connecting it to your firm did not work: " + (FL.err || "no answer") + ". Press Check again."}</p>}
        {allow && x.now === 1 && <div className="t1-row">{allow}</div>}
      </Step>
      <Step n={3} title="Open Tally" done={x.done[2]} now={x.now === 2}>
        <span className="note">Open TallyPrime and your company on that computer.</span>
        {fix(2)}
      </Step>
    </ol>
    <div className="t1-foot">
      {x.now < 3 && <span className="t1-wait" data-t1-wait="" role="status" aria-live="polite"><span className="fl-spin" aria-hidden="true" />{x.now === 0 ? "Waiting for the download…" : x.now === 1 ? (waiting || !f ? "Looking for FinCom Bridge on this computer…" : "Connecting…") : "Waiting for Tally…"}</span>}
      <button type="button" className="btn" data-t1-check="" disabled={ck.busy} onClick={ck.go}>{ck.busy ? "Checking…" : "Check again"}</button>
      {ck.said && <span className="note" data-t1-checked="" role="status">{ck.said}</span>}
    </div>
  </section>;
}

// ---------- connected: the companies seen in Tally, ticked, "Add N as clients"
const ADD = { busy: false, done: 0, of: 0, said: "", bad: false };
export function CompaniesCard({ skip } = {}) {
  const [picked, setPicked] = useState(null), [, kick] = useState(0);
  let rows = []; try { rows = companyRows(); } catch (e) { rows = []; }
  if (skip) rows = rows.filter((r) => !skip.has(r.company));   // (Clients' books: a company a client row already offers to link)
  const name = (cid) => { const c = S.companies && S.companies[cid]; return c && !c.deleted ? c.name : ""; };
  const free = rows.filter((r) => !r.client || !name(r.client));
  const sel = picked || new Set(free.map((r) => r.company));
  const on = free.filter((r) => sel.has(r.company));
  const flip = (k) => { const s = new Set(sel); if (s.has(k)) s.delete(k); else s.add(k); setPicked(s); };
  const write = typeof canWrite !== "function" || canWrite();
  const add = async () => {
    if (ADD.busy || !on.length) return;
    Object.assign(ADD, { busy: true, done: 0, of: on.length, said: "", bad: false }); kick((v) => v + 1);
    let ok = 0; const bad = [];
    for (const r of on) {
      try { const id = await addAsClient(r); if (id) ok++; else bad.push(shown(r.company)); } catch (e) { bad.push(shown(r.company)); }
      ADD.done++; kick((v) => v + 1);
    }
    Object.assign(ADD, { busy: false, said: (ok ? (ok === 1 ? "Added 1 client. Its books come in from Tally by themselves (below)." : "Added " + ok + " clients. Their books come in from Tally by themselves (below).") : "")
      + (bad.length ? (ok ? " " : "") + "Not added: " + bad.join(", ") + ". Try again, or add it from Clients." : ""), bad: bad.length > 0 });
    setPicked(null); if (typeof render === "function") render();
  };
  return <section className="nl-card t1" aria-label="Companies in Tally" data-t1-cos={rows.length}>
    <h2 className="t1-h">{"Companies in Tally" + (rows.length ? " · " + rows.length : "")}</h2>
    {!rows.length ? <p className="note" data-t1-cos-none="">Connected. Open a company in TallyPrime: it shows here within a minute.</p> : <>
      <ul className="t1-cos">{rows.map((r) => { const c = r.client && name(r.client);
        return <li key={r.company} className="t1-co" data-t1-co={r.company} data-t1-linked={c ? "" : undefined}>
          {c ? <span className="t1-mark ok" aria-hidden="true">{TICK}</span>
            : <input type="checkbox" id={"t1co-" + r.company} data-t1-pick={r.company} checked={sel.has(r.company)} disabled={ADD.busy || !write} onChange={() => flip(r.company)} />}
          {c ? <button type="button" className="linkbtn t1-co-name" data-t1-open={r.client} title={"Open " + c} onClick={() => openCompany(r.client)}>{shown(r.company)}</button>
            : <label htmlFor={"t1co-" + r.company} className="t1-co-name">{shown(r.company)}</label>}
          {c ? <button type="button" className="linkbtn note" data-t1-open-client={r.client} onClick={() => openCompany(r.client)}>{"Client: " + c + " ›"}</button>
            : <span className="note">{r.open ? "Open in Tally now" : "Seen in Tally"}</span>}</li>; })}</ul>
      {free.length > 0 && <div className="t1-foot">
        {write ? <button type="button" className="btn primary" data-t1-add={on.length} disabled={ADD.busy || !on.length} onClick={add}>
          {ADD.busy ? "Adding " + Math.min(ADD.done + 1, ADD.of) + " of " + ADD.of + "…" : on.length ? "Add " + on.length + " as client" + (on.length === 1 ? "" : "s") : "Tick the companies to add"}</button>
          : <span className="note">A member of the firm who may make changes adds them as clients.</span>}
      </div>}
      {ADD.said && <p className={"t1-fix" + (ADD.bad ? "" : " ok")} data-t1-added={ADD.bad ? "bad" : "ok"} role="status">{ADD.said}</p>}
    </>}
  </section>;
}

// ---------- the books, one line a client linked: reading… / up to date
function bookLine(r) {
  const l = r.l || {}, e = r.e || {};
  if (l.w === YES && e.w === YES) return { k: "ok", w: "Up to date" + (e.note ? " · " + String(e.note).replace(/^Till/, "till") : "") + (l.note ? " · " + l.note : "") };
  const bits = [l.w === YES ? "" : l.note ? "ledgers " + String(l.note).replace(/^[A-Z]/, (c) => c.toLowerCase()) : "ledgers coming",
    e.note ? (/^entries\b/i.test(e.note) ? "" : "entries ") + String(e.note).replace(/^[A-Z][a-z]/, (c) => c.toLowerCase()) : e.w === YES ? "" : "entries next"].filter(Boolean);
  return { k: e.w === NO || l.failed ? "warn" : "read", w: "Reading from Tally… " + bits.join(" · ") };
}
export function BooksLines() {
  let rows = []; try { rows = (rowsFor({}).rows || []).filter((r) => r.kind === "client" && r.c && r.c.w === YES); } catch (e) { rows = []; }
  if (!rows.length) return null;
  return <section className="nl-card t1" aria-label="Books from Tally" data-t1-books={rows.length}>
    <h2 className="t1-h">Books from Tally</h2>
    <ul className="t1-cos">{rows.map((r) => { const b = bookLine(r);
      return <li key={r.cid} className={"t1-book " + b.k} data-t1-book={r.cid} data-t1-book-state={b.k}>
        <span className={"t1-mark " + (b.k === "ok" ? "ok" : "")} aria-hidden="true">{b.k === "ok" ? TICK : <span className="fl-spin" />}</span>
        <button type="button" className="linkbtn t1-co-name" onClick={() => { if (typeof Rec === "object" && Rec.openClientTab) Rec.openClientTab(r.cid, "dash"); }}>{r.client}</button>
        <span className="note">{b.w}</span></li>; })}</ul>
  </section>;
}

